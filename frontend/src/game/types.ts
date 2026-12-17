export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type OutcomeKind = 'none' | 'victory' | 'defeat';

export type Polarity = 'north' | 'south'; // north = '+', south = '-'

export interface Vec2 {
  x: number;
  y: number;
}

export interface Bobbin {
  id: string;
  laneIndex: number;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  vx: number;
  aimAngle: number; // radians, pointing generally toward blocks/crevasse
  wheelAngle: number;
  hookState: 'idle' | 'casting' | 'hooked' | 'retracting';
  hookPos: Vec2;
  hookVel: Vec2;
  hookedBlockId: string | null;
  threadTension: number; // 0..1
}

export interface PolarityBlock {
  id: string;
  laneIndex: number;
  polarity: Polarity;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  radius: number;
  lockedSlotId: string | null;
  repelFlash: number; // seconds remaining
  snapScale: number; // visual squash/stretch pulse
}

export interface SeamSlot {
  id: string;
  laneIndex: number;
  x: number;
  y: number; // center of the bridge gap
  anchorY: number; // far side anchor Y
  requiredPolarity: Polarity; // opposite of anchorPolarity
  anchorPolarity: Polarity;
  radius: number;
  locked: boolean;
  lockAnim: number; // 0..1
  pairedBlockId: string | null;
}

export type CornicePhase = 'dormant' | 'telegraph' | 'shearing' | 'cooldown';

export interface SnowCornice {
  id: string;
  laneIndex: number;
  x: number;
  width: number;
  yStart: number;
  yEnd: number;
  phase: CornicePhase;
  timer: number;
  graceDuration: number; // initial calm before first cycle
  safeDuration: number;
  telegraphDuration: number;
  shearDuration: number;
  shearProgress: number; // 0..1 during shearing
}

export interface WindGustSegment {
  duration: number;
  targetForce: number;
  turbulence: number;
}

export interface WindState {
  baseForce: number; // px/s^2 horizontal
  gustAmplitude: number;
  gustPeriod: number;
  currentForce: number; // signed horizontal wind force
  gustSequence?: WindGustSegment[];
}

export interface LaneLayout {
  index: number;
  label: string;
  railY: number;
  crevasseTopY: number;
  crevasseBottomY: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  maxSpool: number; // meters
  passiveSpoolDrain: number; // meters/sec
  windSpoolDrain: number; // extra meters/sec while actively winding
  shearPenalty: number; // meters lost if thread is sheared
  lockBonus: number; // meters reclaimed on successful bridge lock
  wind: WindState;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  dailySeedCode?: string;
  lanes: LaneLayout[];
  bobbins: Bobbin[];
  slots: SeamSlot[];
  blocks: PolarityBlock[];
  cornices: SnowCornice[];
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'snow' | 'spark' | 'snap' | 'thread';
  depth: number;
  phase: number;
}

export interface FloatingCue {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface WindHistorySample {
  time: number;
  velocity: number;
  gust: number;
  shearActive: boolean;
}

export interface SimulationState {
  levelId: number;
  levelName: string;
  isDailyChallenge: boolean;
  dailyDateKey: string | null;
  dailySeedCode: string | null;
  elapsed: number;
  spool: number;
  maxSpool: number;
  passiveSpoolDrain: number;
  windSpoolDrain: number;
  shearPenalty: number;
  lockBonus: number;
  activeLane: number;
  lanes: LaneLayout[];
  bobbins: Bobbin[];
  slots: SeamSlot[];
  blocks: PolarityBlock[];
  cornices: SnowCornice[];
  wind: WindState;
  windHistory: WindHistorySample[];
  nextWindSampleTime: number;
  outcome: OutcomeKind;
  outcomeReason: string;
  hitstopTimer: number;
  shakeTrauma: number;
  shearCount: number;
  repelCount: number;
  cues: FloatingCue[];
  nextCueId: number;
}

export interface InputIntent {
  moveX: number; // -1..1 from keyboard
  targetBobbinX: number | null; // pointer world X when dragging/moving
  aimWorld: Vec2 | null;
  winding: boolean; // held Space or mouse button
  castJustPressed: boolean; // edge trigger
  releaseJustPressed: boolean; // edge trigger to drop block if needed
  switchLaneDelta: number; // -1 or 1
  selectLaneIndex: number | null;
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  isDailyChallenge: boolean;
  dailyDateKey: string | null;
  dailySeedCode: string | null;
  elapsed: number;
  spool: number;
  maxSpool: number;
  lockedCount: number;
  totalSlots: number;
  activeLane: number;
  laneCount: number;
  laneLabels: string[];
  windForce: number;
  windBaseForce: number;
  windGustAmplitude: number;
  windGustPeriod: number;
  windGustSequence?: WindGustSegment[];
  windHistory: WindHistorySample[];
  nextShearCountdown: number | null;
  corniceWarning: boolean;
  corniceGraceRemaining: number;
  outcome: OutcomeKind;
  outcomeReason: string;
  shearCount: number;
  repelCount: number;
  score: number;
}
