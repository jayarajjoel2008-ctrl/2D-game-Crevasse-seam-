(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const FORECAST_STEP_SEC = 0.75;
  const FORECAST_STEPS = 4;
  const SVG_NS = 'http://www.w3.org/2000/svg';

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

    const series = history.map((sample, index) => {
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
      const predicted = CS.computeWindFromState(windState, futureTime);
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

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  /**
   * Vanilla SVG wind velocity & gust history chart with +3s lookahead forecast
   * and interactive pointer tooltip.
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
          <span class="wind-legend-item"><span class="wind-swatch wind-swatch-forecast"></span>+3s</span>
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
    const PAD_T = 4;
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
      tooltipEl.innerHTML = `<div class="wind-tip-label">${pt.label}</div><div>${rows.join(
        ' · '
      )}</div>`;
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

      const windDir = hud.windForce >= 0 ? '→' : '←';
      const windAbs = Math.round(Math.abs(hud.windForce));
      speedEl.textContent = `${windDir} ${windAbs}kt`;
      trendEl.textContent = trend;

      const shearSoon =
        hud.corniceWarning ||
        (hud.nextShearCountdown !== null && hud.nextShearCountdown <= 2.5);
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
      const yFor = (val) =>
        PAD_T + (1 - (val - minY) / spanY) * PLOT_H;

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
      const nowIdx = series.findIndex((pt) => pt.label === 'Now');
      if (nowIdx >= 0) {
        const xNow = xFor(nowIdx);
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
      }

      // Velocity area + line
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
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
          .join(' ');
        const areaD = `${lineD} L${velPts[velPts.length - 1][0].toFixed(
          1
        )},${baseY.toFixed(1)} L${velPts[0][0].toFixed(1)},${baseY.toFixed(1)} Z`;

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
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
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
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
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

      updateTooltip();
    }

    return { update };
  }

  CS.buildWindChartSeries = buildWindChartSeries;
  CS.computeWindDomain = computeWindDomain;
  CS.describeGustTrend = describeGustTrend;
  CS.createWindGustChart = createWindGustChart;
})();
