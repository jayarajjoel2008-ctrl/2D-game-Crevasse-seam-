(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const RADAR_HORIZON_SEC = 30;
  const RADAR_STEP_SEC = 1.5;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  /**
   * Projects wind velocity and gust surges across the next 30 seconds
   * using the active level's sinusoidal or Daily Challenge gust sequence.
   */
  function buildWindRadarForecast(
    hud,
    horizonSec = RADAR_HORIZON_SEC,
    stepSec = RADAR_STEP_SEC
  ) {
    const windState = {
      baseForce: hud.windBaseForce,
      gustAmplitude: hud.windGustAmplitude,
      gustPeriod: hud.windGustPeriod,
      currentForce: hud.windForce,
      gustSequence: hud.windGustSequence,
    };

    const threshold =
      typeof hud.peakGustThreshold === 'number'
        ? hud.peakGustThreshold
        : Math.max(
            18,
            Math.max(
              Math.abs(hud.windBaseForce + hud.windGustAmplitude),
              Math.abs(hud.windBaseForce - hud.windGustAmplitude)
            ) * 0.72
          );

    const samples = [];
    const count = Math.floor(horizonSec / stepSec);
    for (let i = 0; i <= count; i++) {
      const offsetSec = Number((i * stepSec).toFixed(2));
      const velocity = Number(
        CS.computeWindFromState(windState, hud.elapsed + offsetSec).toFixed(1)
      );
      const speed = Math.abs(velocity);
      const severity =
        speed >= threshold
          ? 'surge'
          : speed >= threshold * 0.55
          ? 'moderate'
          : 'calm';

      samples.push({
        offsetSec,
        label: offsetSec === 0 ? 'Now' : `+${offsetSec.toFixed(0)}s`,
        velocity,
        speed: Number(speed.toFixed(1)),
        direction: velocity >= 0 ? 'right' : 'left',
        severity,
      });
    }

    // Group contiguous surge samples into discrete surge windows
    const surges = [];
    let current = null;
    for (const s of samples) {
      if (s.severity === 'surge') {
        if (!current) {
          current = {
            startOffset: s.offsetSec,
            endOffset: s.offsetSec,
            peakOffset: s.offsetSec,
            peakForce: s.velocity,
            peakSpeed: s.speed,
            direction: s.direction,
          };
        } else {
          current.endOffset = s.offsetSec;
          if (s.speed > current.peakSpeed) {
            current.peakSpeed = s.speed;
            current.peakForce = s.velocity;
            current.peakOffset = s.offsetSec;
            current.direction = s.direction;
          }
        }
      } else if (current) {
        surges.push(current);
        current = null;
      }
    }
    if (current) surges.push(current);

    let strongestSample = samples[0];
    for (const s of samples) {
      if (s.speed > strongestSample.speed) {
        strongestSample = s;
      }
    }

    return {
      horizonSec,
      threshold,
      samples,
      surges,
      strongestSample,
    };
  }

  /**
   * Vanilla SVG 30-second predictive wind gust weather radar widget:
   * polar sweep scope + 30s surge timeline bars + interactive hover readout.
   */
  function createWeatherRadar(hostEl) {
    hostEl.innerHTML = `
      <div class="radar-scope-wrap" aria-hidden="true">
        <svg viewBox="0 0 48 48" class="radar-scope-svg" data-role="scope"></svg>
      </div>
      <div class="radar-main">
        <div class="radar-header">
          <span class="radar-label">30s Gust Radar</span>
          <span class="font-mono-tabular radar-status-pill" data-role="status">Clear 30s</span>
        </div>
        <div class="radar-bars-wrap" data-role="bars-wrap">
          <svg viewBox="0 0 180 28" preserveAspectRatio="none" class="radar-bars-svg" data-role="bars"></svg>
          <div class="radar-tooltip hidden" data-role="tooltip"></div>
        </div>
        <div class="font-mono-tabular radar-axis">
          <span>Now</span>
          <span>+10s</span>
          <span>+20s</span>
          <span>+30s</span>
        </div>
      </div>
    `;

    const scopeSvg = hostEl.querySelector('[data-role="scope"]');
    const statusEl = hostEl.querySelector('[data-role="status"]');
    const barsWrap = hostEl.querySelector('[data-role="bars-wrap"]');
    const barsSvg = hostEl.querySelector('[data-role="bars"]');
    const tooltipEl = hostEl.querySelector('[data-role="tooltip"]');

    let latestForecast = null;
    let hoverIdx = null;

    function updateTooltip() {
      if (!latestForecast || hoverIdx === null || !latestForecast.samples[hoverIdx]) {
        tooltipEl.classList.add('hidden');
        return;
      }
      const s = latestForecast.samples[hoverIdx];
      const arrow = s.direction === 'right' ? '→' : '←';
      const sevLabel =
        s.severity === 'surge'
          ? '⚠ Wind Surge'
          : s.severity === 'moderate'
          ? 'Moderate'
          : 'Calm';
      tooltipEl.textContent = `${s.label}: ${arrow} ${Math.round(
        s.speed
      )} kt (${sevLabel})`;
      tooltipEl.classList.remove('hidden');
    }

    barsWrap.addEventListener('mousemove', (e) => {
      if (!latestForecast || latestForecast.samples.length === 0) return;
      const rect = barsWrap.getBoundingClientRect();
      const frac = Math.max(
        0,
        Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
      );
      hoverIdx = Math.round(frac * (latestForecast.samples.length - 1));
      updateTooltip();
    });

    barsWrap.addEventListener('mouseleave', () => {
      hoverIdx = null;
      updateTooltip();
    });

    function renderScope(forecast, elapsed) {
      scopeSvg.innerHTML = '';
      const cx = 24;
      const cy = 24;
      const maxR = 20;

      // Range rings (10s, 20s, 30s)
      for (const frac of [0.34, 0.67, 1.0]) {
        scopeSvg.appendChild(
          svgEl('circle', {
            cx,
            cy,
            r: (maxR * frac).toFixed(1),
            fill: 'none',
            stroke: 'rgba(56, 189, 248, 0.24)',
            'stroke-width': '0.9',
          })
        );
      }

      // Crosshairs
      scopeSvg.appendChild(
        svgEl('line', {
          x1: cx - maxR,
          y1: cy,
          x2: cx + maxR,
          y2: cy,
          stroke: 'rgba(56, 189, 248, 0.18)',
          'stroke-width': '0.8',
        })
      );
      scopeSvg.appendChild(
        svgEl('line', {
          x1: cx,
          y1: cy - maxR,
          x2: cx,
          y2: cy + maxR,
          stroke: 'rgba(56, 189, 248, 0.18)',
          'stroke-width': '0.8',
        })
      );

      // Sweeping radar beam
      const sweepRad = ((elapsed * 55) % 360) * (Math.PI / 180);
      const sx = cx + Math.cos(sweepRad) * maxR;
      const sy = cy + Math.sin(sweepRad) * maxR;
      scopeSvg.appendChild(
        svgEl('line', {
          x1: cx,
          y1: cy,
          x2: sx.toFixed(1),
          y2: sy.toFixed(1),
          stroke: 'rgba(56, 189, 248, 0.7)',
          'stroke-width': '1.4',
          'stroke-linecap': 'round',
        })
      );

      // Surge blips mapped by time-to-arrival (radius) and wind direction (left/right)
      forecast.surges.slice(0, 4).forEach((surge, idx) => {
        const radius = Math.max(
          3.5,
          (surge.peakOffset / forecast.horizonSec) * (maxR - 2)
        );
        const baseAngle = surge.direction === 'right' ? 0 : Math.PI;
        const spread = (idx % 2 === 0 ? -1 : 1) * (0.28 + idx * 0.12);
        const bx = cx + Math.cos(baseAngle + spread) * radius;
        const by = cy + Math.sin(baseAngle + spread) * radius;

        scopeSvg.appendChild(
          svgEl('circle', {
            cx: bx.toFixed(1),
            cy: by.toFixed(1),
            r: surge.startOffset === 0 ? '3.1' : '2.4',
            fill: surge.startOffset <= 6 ? '#FB7185' : '#FBBF24',
            'data-radar-blip': 'surge',
          })
        );
      });

      // Center origin dot
      scopeSvg.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: '1.8',
          fill: '#E0F2FE',
        })
      );
    }

    function renderBars(forecast) {
      barsSvg.innerHTML = '';
      const W = 180;
      const H = 28;
      const samples = forecast.samples;
      const maxScale = Math.max(forecast.threshold * 1.35, forecast.strongestSample.speed, 25);
      const barStep = W / samples.length;
      const barW = Math.max(3, barStep - 2);

      // Threshold guide line
      const threshY = H - Math.min(H - 3, (forecast.threshold / maxScale) * (H - 4)) - 1;
      barsSvg.appendChild(
        svgEl('line', {
          x1: 0,
          y1: threshY.toFixed(1),
          x2: W,
          y2: threshY.toFixed(1),
          stroke: 'rgba(251, 113, 133, 0.4)',
          'stroke-width': '0.9',
          'stroke-dasharray': '2 2',
        })
      );

      samples.forEach((s, i) => {
        const barH = Math.max(3, (s.speed / maxScale) * (H - 4));
        const x = i * barStep + 0.5;
        const y = H - barH;
        const fill =
          s.severity === 'surge'
            ? '#FB7185'
            : s.severity === 'moderate'
            ? '#F59E0B'
            : '#38BDF8';

        barsSvg.appendChild(
          svgEl('rect', {
            x: x.toFixed(1),
            y: y.toFixed(1),
            width: barW.toFixed(1),
            height: barH.toFixed(1),
            rx: '1.5',
            fill,
            'data-radar-severity': s.severity,
          })
        );
      });
    }

    function update(hud) {
      const forecast = buildWindRadarForecast(hud);
      latestForecast = forecast;

      const nextSurge = forecast.surges[0] || null;
      if (nextSurge) {
        const dir = nextSurge.direction === 'right' ? '→' : '←';
        if (nextSurge.startOffset === 0) {
          statusEl.textContent = `SURGE NOW · ${dir}${Math.round(nextSurge.peakSpeed)}kt`;
          statusEl.className = 'font-mono-tabular radar-status-pill is-surge';
        } else {
          statusEl.textContent = `Surge +${nextSurge.startOffset.toFixed(0)}s · ${dir}${Math.round(
            nextSurge.peakSpeed
          )}kt`;
          statusEl.className = `font-mono-tabular radar-status-pill ${
            nextSurge.startOffset <= 6 ? 'is-surge' : 'is-warn'
          }`;
        }
      } else {
        statusEl.textContent = `Peak ${Math.round(forecast.strongestSample.speed)}kt · Clear`;
        statusEl.className = 'font-mono-tabular radar-status-pill';
      }

      renderScope(forecast, hud.elapsed || 0);
      renderBars(forecast);
      updateTooltip();
    }

    return { update };
  }

  CS.RADAR_HORIZON_SEC = RADAR_HORIZON_SEC;
  CS.buildWindRadarForecast = buildWindRadarForecast;
  CS.createWeatherRadar = createWeatherRadar;
})();
