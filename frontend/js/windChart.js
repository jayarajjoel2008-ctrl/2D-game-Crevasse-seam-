(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const FORECAST_STEP_SEC = 0.75;
  const FORECAST_STEPS = 6; // +4.5s lookahead
  const FORECAST_HORIZON = FORECAST_STEP_SEC * FORECAST_STEPS;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function classifyOffsetShearPhase(windows, offsetSec) {
    let matched = null;
    for (const w of windows || []) {
      if (offsetSec >= w.startOffset && offsetSec <= w.endOffset) {
        if (w.phase === 'shearing') return 'shearing';
        matched = 'telegraph';
      }
    }
    return matched;
  }

  function buildWindChartSeries(hud) {
    const history =
      hud.windHistory && hud.windHistory.length > 0
        ? hud.windHistory
        : [
            {
              time: hud.elapsed,
              velocity: hud.windForce,
              gust: Math.abs(hud.windForce),
              shearActive: hud.corniceWarning,
            },
          ];

    const anchorTime = history[history.length - 1].time;
    const peakThreshold =
      typeof hud.peakGustThreshold === 'number'
        ? hud.peakGustThreshold
        : Math.max(
            18,
            Math.max(
              Math.abs(hud.windBaseForce + hud.windGustAmplitude),
              Math.abs(hud.windBaseForce - hud.windGustAmplitude)
            ) * 0.72
          );
    const upcomingWindows = hud.upcomingShearWindows || [];

    const series = history.map((sample, index) => {
      const isNow = index === history.length - 1;
      const roundedVel = Number(sample.velocity.toFixed(1));
      const offsetSec = Number((sample.time - anchorTime).toFixed(2));
      const shearPhase = isNow
        ? classifyOffsetShearPhase(upcomingWindows, 0) ||
          (sample.shearActive ? 'shearing' : null)
        : sample.shearActive
        ? 'shearing'
        : null;

      return {
        label: isNow ? 'Now' : `${sample.time.toFixed(1)}s`,
        time: sample.time,
        offsetSec,
        velocity: roundedVel,
        gust: Number(sample.gust.toFixed(1)),
        forecast: isNow ? roundedVel : null,
        shearActive: Boolean(sample.shearActive),
        shearPhase,
        isPeakGust: Math.abs(roundedVel) >= peakThreshold,
      };
    });

    const windState = {
      baseForce: hud.windBaseForce,
      gustAmplitude: hud.windGustAmplitude,
      gustPeriod: hud.windGustPeriod,
      currentForce: hud.windForce,
      gustSequence: hud.windGustSequence,
    };

    for (let i = 1; i <= FORECAST_STEPS; i++) {
      const offset = Number((i * FORECAST_STEP_SEC).toFixed(2));
      const futureTime = anchorTime + offset;
      const predicted = Number(
        CS.computeWindFromState(windState, futureTime).toFixed(1)
      );
      const shearPhase = classifyOffsetShearPhase(upcomingWindows, offset);

      series.push({
        label: `+${offset.toFixed(1)}s`,
        time: Number(futureTime.toFixed(2)),
        offsetSec: offset,
        velocity: null,
        gust: null,
        forecast: predicted,
        shearActive: shearPhase === 'shearing',
        shearPhase,
        isPeakGust: Math.abs(predicted) >= peakThreshold,
      });
    }

    return series;
  }

  function computeWindDomain(hud) {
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

  function describeGustTrend(hud) {
    const nextForce = CS.computeWindFromState(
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

  /**
   * Computes upcoming warning markers: cornice shear sweep starts and the
   * strongest predicted wind gust peak across the +4.5s forecast horizon.
   */
  function extractWarningMarkers(hud, series) {
    const markers = [];
    const windows = hud.upcomingShearWindows || [];

    for (const w of windows) {
      if (w.phase === 'shearing' && w.startOffset <= FORECAST_HORIZON) {
        markers.push({
          kind: 'shear',
          offsetSec: w.startOffset,
          label: `Shear +${w.startOffset.toFixed(1)}s`,
        });
      }
    }

    // If no active shearing onset falls inside +4.5s, mark upcoming telegraph warning onset
    if (markers.length === 0) {
      for (const w of windows) {
        if (w.phase === 'telegraph' && w.startOffset <= FORECAST_HORIZON) {
          markers.push({
            kind: 'telegraph',
            offsetSec: w.startOffset,
            label: `Warn +${w.startOffset.toFixed(1)}s`,
          });
          break;
        }
      }
    }

    // Locate peak wind gust in the forecast window
    let peakPt = null;
    let peakMag = -1;
    for (const pt of series) {
      if (pt.offsetSec > 0 && pt.forecast !== null && pt.isPeakGust) {
        const mag = Math.abs(pt.forecast);
        if (mag > peakMag) {
          peakMag = mag;
          peakPt = pt;
        }
      }
    }

    if (peakPt) {
      markers.push({
        kind: 'peak',
        offsetSec: peakPt.offsetSec,
        velocity: peakPt.forecast,
        label: `Peak ${Math.round(Math.abs(peakPt.forecast))}kt`,
      });
    }

    return markers;
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  /**
   * Vanilla SVG wind velocity & gust history chart with +4.5s lookahead forecast,
   * highlighted shear windows, warning triangle markers, and hover tooltip.
   */
  function createWindGustChart(hostEl) {
    hostEl.innerHTML = `
      <div class="wind-chart-header">
        <div class="wind-chart-title-group">
          <span class="wind-chart-label">Wind &amp; Gust</span>
          <span class="font-mono-tabular wind-chart-speed" data-role="speed">→ 0kt</span>
        </div>
        <span class="font-mono-tabular wind-shear-pill" data-role="shear-pill">Steady</span>
      </div>
      <div class="wind-chart-plot" data-role="plot">
        <svg viewBox="0 0 220 50" preserveAspectRatio="none" class="wind-chart-svg" data-role="svg"></svg>
        <div class="wind-chart-tooltip hidden" data-role="tooltip"></div>
      </div>
      <div class="wind-chart-legend">
        <div class="wind-legend-items">
          <span class="wind-legend-item"><span class="wind-swatch wind-swatch-vel"></span>Vel</span>
          <span class="wind-legend-item"><span class="wind-swatch wind-swatch-gust"></span>Gust</span>
          <span class="wind-legend-item"><span class="wind-swatch wind-swatch-forecast"></span>+4.5s</span>
          <span class="wind-legend-item wind-legend-shear"><span class="wind-swatch wind-swatch-shear"></span>Shear</span>
        </div>
        <span class="font-mono-tabular wind-trend" data-role="trend">Steady</span>
      </div>
    `;

    const speedEl = hostEl.querySelector('[data-role="speed"]');
    const shearPillEl = hostEl.querySelector('[data-role="shear-pill"]');
    const plotEl = hostEl.querySelector('[data-role="plot"]');
    const svg = hostEl.querySelector('[data-role="svg"]');
    const tooltipEl = hostEl.querySelector('[data-role="tooltip"]');
    const trendEl = hostEl.querySelector('[data-role="trend"]');

    let latestSeries = [];
    let hoverIdx = null;

    const VB_W = 220;
    const VB_H = 50;
    const PAD_L = 24;
    const PAD_R = 4;
    const PAD_T = 6;
    const PAD_B = 4;
    const PLOT_W = VB_W - PAD_L - PAD_R;
    const PLOT_H = VB_H - PAD_T - PAD_B;

    function updateTooltip() {
      if (hoverIdx === null || !latestSeries[hoverIdx]) {
        tooltipEl.classList.add('hidden');
        return;
      }
      const pt = latestSeries[hoverIdx];
      const rows = [];
      if (pt.velocity !== null) {
        rows.push(`Vel: ${pt.velocity} kt`);
      }
      if (pt.gust !== null) {
        rows.push(`Gust: ${pt.gust} kt`);
      }
      if (pt.forecast !== null && pt.velocity === null) {
        rows.push(`Forecast: ${pt.forecast} kt`);
      }
      const tags = [];
      if (pt.shearPhase === 'shearing') tags.push('⚠ SHEAR');
      else if (pt.shearPhase === 'telegraph') tags.push('⚠ Warning');
      if (pt.isPeakGust) tags.push('Peak Gust');

      tooltipEl.innerHTML = `<div class="wind-tip-label">${pt.label}${
        tags.length ? ` · <span class="wind-tip-warn">${tags.join(' · ')}</span>` : ''
      }</div><div>${rows.join(' · ')}</div>`;
      tooltipEl.classList.remove('hidden');
    }

    plotEl.addEventListener('mousemove', (e) => {
      if (latestSeries.length === 0) return;
      const rect = plotEl.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const frac = Math.max(
        0,
        Math.min(1, (relX * VB_W - PAD_L) / Math.max(1, PLOT_W))
      );
      hoverIdx = Math.round(frac * (latestSeries.length - 1));
      updateTooltip();
    });

    plotEl.addEventListener('mouseleave', () => {
      hoverIdx = null;
      updateTooltip();
    });

    function update(hud) {
      const series = buildWindChartSeries(hud);
      latestSeries = series;
      const [minY, maxY] = computeWindDomain(hud);
      const trend = describeGustTrend(hud);
      const markers = extractWarningMarkers(hud, series);

      const windDir = hud.windForce >= 0 ? '→' : '←';
      const windAbs = Math.round(Math.abs(hud.windForce));
      speedEl.textContent = `${windDir} ${windAbs}kt`;
      trendEl.textContent = trend;

      const shearSoon =
        hud.corniceWarning ||
        (hud.nextShearCountdown !== null && hud.nextShearCountdown <= 3.5);
      shearPillEl.className = `font-mono-tabular wind-shear-pill ${
        shearSoon ? 'is-alert' : ''
      }`;
      shearPillEl.textContent = hud.corniceWarning
        ? 'SHEAR'
        : hud.nextShearCountdown !== null
        ? `Shear ${hud.nextShearCountdown.toFixed(1)}s`
        : trend;

      const xFor = (i) =>
        PAD_L + (series.length <= 1 ? 0 : (i / (series.length - 1)) * PLOT_W);
      const spanY = Math.max(1, maxY - minY);
      const yFor = (val) => PAD_T + (1 - (val - minY) / spanY) * PLOT_H;

      const nowIdx = Math.max(
        0,
        series.findIndex((pt) => pt.label === 'Now')
      );
      const xNow = xFor(nowIdx);
      const forecastSpanW = xFor(series.length - 1) - xNow;
      const xForOffset = (offsetSec) =>
        xNow +
        (Math.max(0, Math.min(FORECAST_HORIZON, offsetSec)) / FORECAST_HORIZON) *
          forecastSpanW;

      svg.innerHTML = '';

      const defs = svgEl('defs');
      const grad = svgEl('linearGradient', {
        id: 'windVelocityFill',
        x1: '0',
        y1: '0',
        x2: '0',
        y2: '1',
      });
      grad.appendChild(
        svgEl('stop', {
          offset: '5%',
          'stop-color': '#38BDF8',
          'stop-opacity': '0.42',
        })
      );
      grad.appendChild(
        svgEl('stop', {
          offset: '95%',
          'stop-color': '#38BDF8',
          'stop-opacity': '0.04',
        })
      );
      defs.appendChild(grad);
      svg.appendChild(defs);

      // Highlighted upcoming wind shear windows (telegraph warning & active shearing)
      for (const w of hud.upcomingShearWindows || []) {
        const x1 = xForOffset(w.startOffset);
        const x2 = xForOffset(w.endOffset);
        const bandW = Math.max(2, x2 - x1);
        const isShearing = w.phase === 'shearing';

        svg.appendChild(
          svgEl('rect', {
            x: x1.toFixed(1),
            y: PAD_T,
            width: bandW.toFixed(1),
            height: PLOT_H,
            fill: isShearing
              ? 'rgba(244, 63, 94, 0.25)'
              : 'rgba(245, 158, 11, 0.14)',
            'data-shear-band': w.phase,
          })
        );
        svg.appendChild(
          svgEl('line', {
            x1: x1.toFixed(1),
            y1: PAD_T,
            x2: (x1 + bandW).toFixed(1),
            y2: PAD_T,
            stroke: isShearing ? '#FB7185' : '#FBBF24',
            'stroke-width': isShearing ? '2' : '1.2',
            'stroke-dasharray': isShearing ? '' : '2 2',
          })
        );
      }

      // Y-axis reference labels
      const ticks = [maxY, Math.round((maxY + minY) * 0.5), minY];
      for (const tickVal of ticks) {
        const txt = svgEl('text', {
          x: PAD_L - 3,
          y: yFor(tickVal) + 3,
          'text-anchor': 'end',
          fill: '#94A3B8',
          'font-size': '8',
          'font-family': 'JetBrains Mono, monospace',
        });
        txt.textContent = String(tickVal);
        svg.appendChild(txt);
      }

      // 0 kt reference line
      if (minY <= 0 && maxY >= 0) {
        const y0 = yFor(0);
        svg.appendChild(
          svgEl('line', {
            x1: PAD_L,
            y1: y0,
            x2: VB_W - PAD_R,
            y2: y0,
            stroke: 'rgba(148, 163, 184, 0.35)',
            'stroke-width': '1',
            'stroke-dasharray': '2 2',
          })
        );
      }

      // "Now" divider line
      svg.appendChild(
        svgEl('line', {
          x1: xNow,
          y1: PAD_T,
          x2: xNow,
          y2: VB_H - PAD_B,
          stroke: 'rgba(251, 191, 36, 0.65)',
          'stroke-width': '1.5',
        })
      );

      // Velocity area + line + gust + forecast curves
      const velPts = [];
      const gustPts = [];
      const forecastPts = [];
      series.forEach((pt, idx) => {
        const x = xFor(idx);
        if (pt.velocity !== null) velPts.push([x, yFor(pt.velocity)]);
        if (pt.gust !== null) gustPts.push([x, yFor(pt.gust)]);
        if (pt.forecast !== null) forecastPts.push([x, yFor(pt.forecast)]);
      });

      if (velPts.length >= 2) {
        const baseY = minY <= 0 && maxY >= 0 ? yFor(0) : yFor(minY);
        const lineD = velPts
          .map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
          )
          .join(' ');
        const areaD = `${lineD} L${velPts[velPts.length - 1][0].toFixed(
          1
        )},${baseY.toFixed(1)} L${velPts[0][0].toFixed(1)},${baseY.toFixed(
          1
        )} Z`;

        svg.appendChild(
          svgEl('path', {
            d: areaD,
            fill: 'url(#windVelocityFill)',
          })
        );
        svg.appendChild(
          svgEl('path', {
            d: lineD,
            fill: 'none',
            stroke: '#38BDF8',
            'stroke-width': '1.75',
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          })
        );
      }

      if (gustPts.length >= 2) {
        const gustD = gustPts
          .map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
          )
          .join(' ');
        svg.appendChild(
          svgEl('path', {
            d: gustD,
            fill: 'none',
            stroke: '#F59E0B',
            'stroke-width': '1.35',
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          })
        );
      }

      if (forecastPts.length >= 2) {
        const fD = forecastPts
          .map(
            (p, idx) =>
              `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
          )
          .join(' ');
        svg.appendChild(
          svgEl('path', {
            d: fD,
            fill: 'none',
            stroke: '#7DD3FC',
            'stroke-width': '1.4',
            'stroke-dasharray': '3 3',
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          })
        );
      }

      // Warning markers for upcoming shear windows & peak wind gusts
      for (const m of markers) {
        const mx = xForOffset(m.offsetSec);
        if (m.kind === 'shear' || m.kind === 'telegraph') {
          const color = m.kind === 'shear' ? '#FB7185' : '#FBBF24';
          svg.appendChild(
            svgEl('line', {
              x1: mx.toFixed(1),
              y1: PAD_T,
              x2: mx.toFixed(1),
              y2: VB_H - PAD_B,
              stroke: color,
              'stroke-width': '1',
              'stroke-dasharray': '2 2',
            })
          );
          // Warning triangle marker at top of shear window
          svg.appendChild(
            svgEl('polygon', {
              points: `${mx.toFixed(1)},${PAD_T - 4} ${(mx - 3.2).toFixed(
                1
              )},${PAD_T + 2} ${(mx + 3.2).toFixed(1)},${PAD_T + 2}`,
              fill: color,
              'data-warning-marker': m.kind,
            })
          );
        } else if (m.kind === 'peak' && typeof m.velocity === 'number') {
          const py = yFor(m.velocity);
          svg.appendChild(
            svgEl('circle', {
              cx: mx.toFixed(1),
              cy: py.toFixed(1),
              r: '3',
              fill: '#FBBF24',
              stroke: '#0B1722',
              'stroke-width': '1',
              'data-warning-marker': 'peak',
            })
          );
        }
      }

      updateTooltip();
    }

    return { update };
  }

  CS.buildWindChartSeries = buildWindChartSeries;
  CS.computeWindDomain = computeWindDomain;
  CS.describeGustTrend = describeGustTrend;
  CS.extractWarningMarkers = extractWarningMarkers;
  CS.createWindGustChart = createWindGustChart;
})();
