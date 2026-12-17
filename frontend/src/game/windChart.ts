import { computeWindFromState } from './physics';
import { HudSnapshot } from './types';

export interface WindChartDatum {
  label: string;
  time: number;
  velocity: number | null;
  gust: number | null;
  forecast: number | null;
  shearActive: boolean;
}

const FORECAST_STEP_SEC = 0.75;
const FORECAST_STEPS = 4;

/**
 * Combines recorded wind velocity & gust samples with a short lookahead
 * trajectory so players can anticipate upcoming gust reversals and shear peaks.
 */
export function buildWindChartSeries(hud: HudSnapshot): WindChartDatum[] {
  const history =
    hud.windHistory.length > 0
      ? hud.windHistory
      : [
          {
            time: hud.elapsed,
            velocity: hud.windForce,
            gust: Math.abs(hud.windForce),
            shearActive: hud.corniceWarning,
          },
        ];

  const series: WindChartDatum[] = history.map((sample, index) => {
    const isNow = index === history.length - 1;
    const roundedVel = Number(sample.velocity.toFixed(1));
    return {
      label: isNow ? 'Now' : `${sample.time.toFixed(1)}s`,
      time: sample.time,
      velocity: roundedVel,
      gust: Number(sample.gust.toFixed(1)),
      forecast: isNow ? roundedVel : null,
      shearActive: sample.shearActive,
    };
  });

  const anchorTime = history[history.length - 1].time;
  const windState = {
    baseForce: hud.windBaseForce,
    gustAmplitude: hud.windGustAmplitude,
    gustPeriod: hud.windGustPeriod,
    currentForce: hud.windForce,
    gustSequence: hud.windGustSequence,
  };

  for (let i = 1; i <= FORECAST_STEPS; i++) {
    const offset = i * FORECAST_STEP_SEC;
    const futureTime = anchorTime + offset;
    const predicted = computeWindFromState(windState, futureTime);
    series.push({
      label: `+${offset.toFixed(1)}s`,
      time: Number(futureTime.toFixed(2)),
      velocity: null,
      gust: null,
      forecast: Number(predicted.toFixed(1)),
      shearActive: false,
    });
  }

  return series;
}

/**
 * Computes a stable symmetric-safe Y domain covering signed wind velocity
 * and gust magnitude without frame-to-frame axis jitter.
 */
export function computeWindDomain(hud: HudSnapshot): [number, number] {
  const peakPos = Math.max(0, hud.windBaseForce + hud.windGustAmplitude);
  const peakNeg = Math.min(0, hud.windBaseForce - hud.windGustAmplitude);
  const maxGustMag = Math.max(
    Math.abs(hud.windBaseForce + hud.windGustAmplitude),
    Math.abs(hud.windBaseForce - hud.windGustAmplitude),
    10
  );
  const upper = Math.ceil((Math.max(peakPos, maxGustMag) + 6) / 5) * 5;
  const lower = Math.floor((peakNeg - 6) / 5) * 5;
  return [lower, upper];
}

/**
 * Returns whether absolute wind speed is currently building, easing, or cresting.
 */
export function describeGustTrend(hud: HudSnapshot): 'Rising' | 'Easing' | 'Steady' {
  const nextForce = computeWindFromState(
    {
      baseForce: hud.windBaseForce,
      gustAmplitude: hud.windGustAmplitude,
      gustPeriod: hud.windGustPeriod,
      currentForce: hud.windForce,
      gustSequence: hud.windGustSequence,
    },
    hud.elapsed + FORECAST_STEP_SEC
  );
  const delta = Math.abs(nextForce) - Math.abs(hud.windForce);
  if (delta > 1.5) return 'Rising';
  if (delta < -1.5) return 'Easing';
  return 'Steady';
}
