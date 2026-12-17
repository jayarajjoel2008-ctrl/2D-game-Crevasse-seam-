import React, { useMemo } from 'react';
import {
  Area,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HudSnapshot } from '../game/types';
import {
  buildWindChartSeries,
  computeWindDomain,
  describeGustTrend,
} from '../game/windChart';

interface WindGustChartProps {
  hud: HudSnapshot;
}

export const WindGustChart: React.FC<WindGustChartProps> = ({ hud }) => {
  const series = useMemo(() => buildWindChartSeries(hud), [hud]);
  const domain = useMemo(
    () => computeWindDomain(hud),
    [hud.windBaseForce, hud.windGustAmplitude]
  );
  const trend = describeGustTrend(hud);

  const windDir = hud.windForce >= 0 ? '→' : '←';
  const windAbs = Math.round(Math.abs(hud.windForce));
  const shearSoon =
    hud.corniceWarning ||
    (hud.nextShearCountdown !== null && hud.nextShearCountdown <= 2.5);

  return (
    <section
      aria-label="Real-time wind velocity and gust history"
      data-testid="wind-gust-chart"
      className="pointer-events-auto hidden sm:flex flex-col w-52 md:w-60 px-3 py-2 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 shadow-lg"
    >
      {/* Compact Header: Telemetry & Shear Anticipation */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-sky-300/80 font-medium whitespace-nowrap">
            Wind &amp; Gust
          </span>
          <span className="font-mono-tabular text-[11px] font-bold text-sky-100 whitespace-nowrap">
            {windDir} {windAbs}kt
          </span>
        </div>

        <span
          className={`font-mono-tabular text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
            shearSoon
              ? 'bg-amber-500/20 text-amber-300 border-amber-400/45'
              : 'bg-slate-800/80 text-slate-300 border-slate-700/70'
          }`}
        >
          {hud.corniceWarning
            ? 'SHEAR'
            : hud.nextShearCountdown !== null
            ? `Shear ${hud.nextShearCountdown.toFixed(1)}s`
            : trend}
        </span>
      </div>

      {/* Real-time Recharts Velocity & Gust History + +3s Forecast */}
      <div className="w-full h-12">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={series}
            margin={{ top: 2, right: 2, bottom: 0, left: -28 }}
          >
            <defs>
              <linearGradient id="windVelocityFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.42} />
                <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <XAxis dataKey="label" hide />
            <YAxis
              domain={domain}
              tick={{ fontSize: 9, fill: '#94A3B8' }}
              tickCount={3}
              axisLine={false}
              tickLine={false}
              width={32}
            />
            <ReferenceLine
              y={0}
              stroke="rgba(148, 163, 184, 0.35)"
              strokeDasharray="2 2"
            />
            <ReferenceLine
              x="Now"
              stroke="rgba(251, 191, 36, 0.65)"
              strokeWidth={1.5}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#091521',
                border: '1px solid rgba(186, 230, 253, 0.2)',
                borderRadius: '8px',
                fontSize: '11px',
                padding: '4px 8px',
                color: '#F8FAFC',
              }}
              labelStyle={{ color: '#7DD3FC', fontWeight: 600 }}
              formatter={(value, name) => [`${value} kt`, name]}
            />
            <Area
              type="monotone"
              dataKey="velocity"
              name="Velocity"
              stroke="#38BDF8"
              strokeWidth={1.75}
              fill="url(#windVelocityFill)"
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="gust"
              name="Gust |kt|"
              stroke="#F59E0B"
              strokeWidth={1.35}
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
            <Line
              type="monotone"
              dataKey="forecast"
              name="Forecast"
              stroke="#7DD3FC"
              strokeWidth={1.4}
              strokeDasharray="3 3"
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Compact Legend & Gust Trend */}
      <div className="flex items-center justify-between text-[9px] text-slate-400 mt-0.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-0.5 bg-sky-400 inline-block" />
            Vel
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-0.5 bg-amber-400 inline-block" />
            Gust
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-0.5 border-t border-dashed border-sky-300 inline-block" />
            +3s
          </span>
        </div>
        <span className="font-mono-tabular text-sky-200/75">{trend}</span>
      </div>
    </section>
  );
};
