import { createSimulationFromConfig } from './levels';
import { computeWindFromState } from './physics';
import {
  Bobbin,
  LevelConfig,
  Polarity,
  PolarityBlock,
  SeamSlot,
  SimulationState,
  SnowCornice,
  WindGustSegment,
} from './types';

export const DAILY_CHALLENGE_LEVEL_ID = 3;

const ALPINE_PREFIXES = [
  'Serrate',
  'Rimeward',
  'Kestrel',
  'Windcarved',
  'Boreal',
  'Glacier',
  'Shearline',
  'Frostbite',
];

const ALPINE_SUFFIXES = [
  'Couloir',
  'Traverse',
  'Icefield',
  'Saddle',
  'Cornice',
  'Crevasse',
  'Divide',
  'Chasm',
];

/**
 * Returns the UTC calendar key (`YYYY-MM-DD`) so every player shares the same
 * daily seed regardless of local timezone.
 */
export function getDailyDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Deterministic 32-bit FNV-1a hash of a seed string.
 */
export function hashSeedString(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) || 0x9e3779b9;
}

/**
 * Mulberry32 deterministic PRNG returning values in [0, 1).
 */
export function createSeededRng(seed: string | number): () => number {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeedString(seed);
  if (state === 0) state = 0x6d2b79f5;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatDailySeedCode(dateKey: string): string {
  const num = hashSeedString(`crevasse-seam:${dateKey}`);
  return `CS-${num.toString(36).toUpperCase().padStart(6, '0').slice(0, 6)}`;
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function pickPolarity(rng: () => number): Polarity {
  return rng() < 0.5 ? 'north' : 'south';
}

function oppositePolarity(p: Polarity): Polarity {
  return p === 'north' ? 'south' : 'north';
}

/**
 * Builds a deterministic randomized sequence of wind gust segments with
 * shifting crosswind reversals, bursts, and brief calm pockets.
 */
export function generateDailyGustSequence(rng: () => number): WindGustSegment[] {
  const count = 8;
  const segments: WindGustSegment[] = [];
  let dir = rng() < 0.5 ? -1 : 1;

  for (let i = 0; i < count; i++) {
    // Alternate strong gusts with occasional lulls or direction flips
    const isLull = i > 0 && rng() < 0.25;
    if (rng() < 0.65) dir *= -1;

    const magnitude = isLull
      ? randRange(rng, 4, 15)
      : randRange(rng, 28, 56);
    segments.push({
      duration: Number(randRange(rng, 3.8, 6.8).toFixed(2)),
      targetForce: Number((dir * magnitude).toFixed(1)),
      turbulence: Number(randRange(rng, 2.5, 7.5).toFixed(1)),
    });
  }

  return segments;
}

function computeWindBounds(sequence: WindGustSegment[]): {
  baseForce: number;
  gustAmplitude: number;
} {
  let minF = Infinity;
  let maxF = -Infinity;
  for (const seg of sequence) {
    minF = Math.min(minF, seg.targetForce - seg.turbulence);
    maxF = Math.max(maxF, seg.targetForce + seg.turbulence);
  }
  const baseForce = Number(((minF + maxF) * 0.5).toFixed(1));
  const gustAmplitude = Number(((maxF - minF) * 0.5).toFixed(1));
  return { baseForce, gustAmplitude };
}

/**
 * Generates a deterministic daily alpine icefield configuration from `dateKey`.
 */
export function generateDailyChallengeConfig(
  dateKey = getDailyDateKey()
): LevelConfig {
  const rng = createSeededRng(`daily-icefield:${dateKey}`);
  const seedCode = formatDailySeedCode(dateKey);

  const prefix = ALPINE_PREFIXES[Math.floor(rng() * ALPINE_PREFIXES.length)];
  const suffix = ALPINE_SUFFIXES[Math.floor(rng() * ALPINE_SUFFIXES.length)];

  const gustSequence = generateDailyGustSequence(rng);
  const { baseForce, gustAmplitude } = computeWindBounds(gustSequence);
  const windState = {
    baseForce,
    gustAmplitude,
    gustPeriod: 6.0,
    currentForce: 0,
    gustSequence,
  };
  windState.currentForce = Number(computeWindFromState(windState, 0).toFixed(1));

  const lanes = [
    {
      index: 0,
      label: 'Upper Ridge',
      railY: 132,
      crevasseTopY: 175,
      crevasseBottomY: 342,
    },
    {
      index: 1,
      label: 'Lower Gorge',
      railY: 432,
      crevasseTopY: 475,
      crevasseBottomY: 642,
    },
  ];

  const bobbins: Bobbin[] = lanes.map((lane, idx) => {
    const startX = Math.round(randRange(rng, 280, 1000));
    return {
      id: `daily-bobbin-${idx}`,
      laneIndex: idx,
      x: startX,
      y: lane.railY,
      minX: 160,
      maxX: 1120,
      vx: 0,
      aimAngle: Math.PI / 2,
      wheelAngle: 0,
      hookState: 'idle',
      hookPos: { x: startX, y: lane.railY },
      hookVel: { x: 0, y: 0 },
      hookedBlockId: null,
      threadTension: 0,
    };
  });

  const slots: SeamSlot[] = [];
  const blocks: PolarityBlock[] = [];
  const cornices: SnowCornice[] = [];

  for (let laneIdx = 0; laneIdx < lanes.length; laneIdx++) {
    const lane = lanes[laneIdx];
    const leftSlotX = Math.round(randRange(rng, 255, 445));
    const rightSlotX = Math.round(randRange(rng, 825, 1015));

    // Ensure one slot of each polarity per lane for tactical variety
    const leftAnchor = pickPolarity(rng);
    const rightAnchor = oppositePolarity(leftAnchor);

    const slotXs = [leftSlotX, rightSlotX];
    const anchors = [leftAnchor, rightAnchor];

    for (let s = 0; s < 2; s++) {
      slots.push({
        id: `daily-slot-${laneIdx}-${s}`,
        laneIndex: laneIdx,
        x: slotXs[s],
        y: lane.crevasseTopY + 37,
        anchorY: lane.crevasseTopY + 5,
        anchorPolarity: anchors[s],
        requiredPolarity: oppositePolarity(anchors[s]),
        radius: 40,
        locked: false,
        lockAnim: 0,
        pairedBlockId: null,
      });
    }

    // Guarantee at least one north and one south block per lane + one seeded wildcard
    const blockPolarities: Polarity[] = ['north', 'south', pickPolarity(rng)];
    // Shuffle block polarities deterministically
    for (let i = blockPolarities.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = blockPolarities[i];
      blockPolarities[i] = blockPolarities[j];
      blockPolarities[j] = tmp;
    }

    const blockBands = [
      [230, 410],
      [540, 720],
      [860, 1040],
    ];
    for (let b = 0; b < 3; b++) {
      const bx = Math.round(randRange(rng, blockBands[b][0], blockBands[b][1]));
      const by = lane.crevasseBottomY - Math.round(randRange(rng, 22, 34));
      blocks.push({
        id: `daily-blk-${laneIdx}-${b}`,
        laneIndex: laneIdx,
        polarity: blockPolarities[b],
        x: bx,
        y: by,
        homeX: bx,
        homeY: by,
        vx: 0,
        vy: 0,
        radius: 23,
        lockedSlotId: null,
        repelFlash: 0,
        snapScale: 1,
      });
    }

    const grace = Number(randRange(rng, 3.8, 6.8).toFixed(1));
    cornices.push({
      id: `daily-cornice-${laneIdx}`,
      laneIndex: laneIdx,
      x: Math.round(randRange(rng, 380, 660)),
      width: Math.round(randRange(rng, 210, 260)),
      yStart: lane.railY + 23,
      yEnd: lane.crevasseBottomY + 13,
      phase: 'dormant',
      timer: grace,
      graceDuration: grace,
      safeDuration: Number(randRange(rng, 3.4, 4.6).toFixed(2)),
      telegraphDuration: Number(randRange(rng, 1.45, 1.8).toFixed(2)),
      shearDuration: 0.5,
      shearProgress: 0,
    });
  }

  return {
    id: DAILY_CHALLENGE_LEVEL_ID,
    name: `${prefix} ${suffix}`,
    subtitle: `Daily Seed ${seedCode} (${dateKey}) · Randomized gusts & seeded crevasse`,
    isDailyChallenge: true,
    dailyDateKey: dateKey,
    dailySeedCode: seedCode,
    maxSpool: 94,
    passiveSpoolDrain: 1.2,
    windSpoolDrain: 1.7,
    shearPenalty: 13,
    lockBonus: 6,
    wind: windState,
    lanes,
    bobbins,
    slots,
    blocks,
    cornices,
  };
}

export function createDailySimulation(
  dateKey = getDailyDateKey()
): SimulationState {
  return createSimulationFromConfig(generateDailyChallengeConfig(dateKey));
}
