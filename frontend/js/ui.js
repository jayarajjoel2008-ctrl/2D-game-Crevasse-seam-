(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  function createUiController(handlers) {
    const titleOverlay = document.getElementById('title-overlay');
    const openGalleryBtn = document.getElementById('open-gallery-btn');
    const startBtn = document.getElementById('start-btn');
    const levelGrid = document.getElementById('level-grid');
    const dailyCard = document.getElementById('daily-card');
    const dailySeedPill = document.getElementById('daily-seed-pill');
    const dailyStats = document.getElementById('daily-stats');
    const dailyName = document.getElementById('daily-name');
    const callsignLabel = document.getElementById('callsign-label');
    const callsignInput = document.getElementById('callsign-input');
    const dailyTopRuns = document.getElementById('daily-top-runs');

    const gameHud = document.getElementById('game-hud');
    const hudLevelKicker = document.getElementById('hud-level-kicker');
    const hudSeams = document.getElementById('hud-seams');
    const seamsProgressFill = document.getElementById('seams-progress-fill');
    const hudSpool = document.getElementById('hud-spool');
    const spoolTrack = document.getElementById('spool-track');
    const spoolGhost = document.getElementById('spool-ghost');
    const spoolFill = document.getElementById('spool-fill');
    const hudScore = document.getElementById('hud-score');
    const hudWind = document.getElementById('hud-wind');
    const hudTime = document.getElementById('hud-time');
    const hudLiveStatus = document.getElementById('hud-live-status');
    const laneSwitcher = document.getElementById('lane-switcher');
    const windChartHost = document.getElementById('wind-gust-chart');
    const weatherRadarHost = document.getElementById('weather-radar-widget');
    const anchorBtn = document.getElementById('anchor-btn');
    const muteBtn = document.getElementById('mute-btn');
    const muteIconSvg = document.getElementById('mute-icon-svg');
    const restartBtn = document.getElementById('restart-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const hudGuidance = document.getElementById('hud-guidance');
    const hudAvalancheBanner = document.getElementById('hud-avalanche-banner');
    const hudAvalancheBadge = document.getElementById('hud-avalanche-badge');
    const hudAvalancheText = document.getElementById('hud-avalanche-text');
    const hudAvalancheMetrics = document.getElementById('hud-avalanche-metrics');
    const hudTensionAlert = document.getElementById('hud-tension-alert');
    const hudTensionAlertText = document.getElementById('hud-tension-alert-text');
    const hudTensionPct = document.getElementById('hud-tension-pct');

    const dpadUp = document.getElementById('dpad-up');
    const dpadDown = document.getElementById('dpad-down');
    const dpadLeft = document.getElementById('dpad-left');
    const dpadRight = document.getElementById('dpad-right');
    const touchCastBtn = document.getElementById('touch-cast-btn');
    const touchReleaseBtn = document.getElementById('touch-release-btn');
    const touchAnchorBtn = document.getElementById('touch-anchor-btn');

    const statusModal = document.getElementById('status-modal');
    const modalKicker = document.getElementById('modal-kicker');
    const modalSeedPill = document.getElementById('modal-seed-pill');
    const modalTitle = document.getElementById('modal-title');
    const modalSubtitle = document.getElementById('modal-subtitle');
    const modalDailyBanner = document.getElementById('modal-daily-banner');
    const modalDailyScore = document.getElementById('modal-daily-score');
    const modalNewBest = document.getElementById('modal-new-best');
    const modalRank = document.getElementById('modal-rank');
    const modalSeams = document.getElementById('modal-seams');
    const modalMidLabel = document.getElementById('modal-mid-label');
    const modalMidVal = document.getElementById('modal-mid-val');
    const modalTime = document.getElementById('modal-time');
    const modalLeaderboard = document.getElementById('modal-leaderboard');
    const modalLeaderboardTitle = document.getElementById('modal-leaderboard-title');
    const modalLeaderboardList = document.getElementById('modal-leaderboard-list');
    const modalActions = document.getElementById('modal-actions');

    const windChart = CS.createWindGustChart(windChartHost);
    const weatherRadar = weatherRadarHost
      ? CS.createWeatherRadar(weatherRadarHost)
      : null;

    let ghostWidth = 100;
    let ghostTimerId = 0;
    let lastSpoolPct = 100;
    let lastRenderedScore = -1;
    let scoreBumpTimer = 0;
    let lastRenderedMuted = null;
    let lastLaneLabelsKey = '';
    let lastChartSampleTime = -1;
    let lastChartLevelId = -1;
    let lastRadarTime = -1;

    // Static listeners
    openGalleryBtn.addEventListener('click', () => handlers.onOpenGallery());
    startBtn.addEventListener('click', () => handlers.onStart());

    dailyCard.addEventListener('click', () =>
      handlers.onSelectLevel(CS.DAILY_CHALLENGE_LEVEL_ID)
    );
    dailyCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlers.onSelectLevel(CS.DAILY_CHALLENGE_LEVEL_ID);
      }
    });

    callsignLabel.addEventListener('click', (e) => e.stopPropagation());
    callsignInput.addEventListener('click', (e) => e.stopPropagation());
    callsignInput.addEventListener('input', (e) =>
      handlers.onChangeCallsign(e.target.value)
    );

    if (anchorBtn) {
      anchorBtn.addEventListener('click', () => {
        anchorBtn.blur();
        handlers.onAnchorToggle();
      });
    }
    muteBtn.addEventListener('click', () => {
      muteBtn.blur();
      handlers.onToggleMute();
    });
    restartBtn.addEventListener('click', () => {
      restartBtn.blur();
      handlers.onRestart();
    });
    pauseBtn.addEventListener('click', () => {
      pauseBtn.blur();
      handlers.onPause();
    });

    function bindHoldButton(btn, onPress, onRelease) {
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('is-pressed');
        onPress();
      };
      const end = (e) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        if (btn.classList.contains('is-pressed')) {
          btn.classList.remove('is-pressed');
          if (onRelease) onRelease();
        }
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('pointerleave', end);
    }

    bindHoldButton(
      dpadLeft,
      () => handlers.onTouchMove('left', true),
      () => handlers.onTouchMove('left', false)
    );
    bindHoldButton(
      dpadRight,
      () => handlers.onTouchMove('right', true),
      () => handlers.onTouchMove('right', false)
    );

    // Smooth thumb sliding between Left and Right on the D-pad cluster
    const dpadCluster = dpadLeft ? dpadLeft.parentElement : null;
    if (dpadCluster) {
      let slidingHorizontal = false;
      dpadCluster.addEventListener('pointerdown', (e) => {
        if (e.target === dpadLeft || e.target === dpadRight) {
          slidingHorizontal = true;
        }
      });
      dpadCluster.addEventListener('pointermove', (e) => {
        if (!slidingHorizontal || !dpadLeft || !dpadRight) return;
        const leftRect = dpadLeft.getBoundingClientRect();
        const rightRect = dpadRight.getBoundingClientRect();
        const inLeft =
          e.clientX >= leftRect.left &&
          e.clientX <= leftRect.right &&
          e.clientY >= leftRect.top &&
          e.clientY <= leftRect.bottom;
        const inRight =
          e.clientX >= rightRect.left &&
          e.clientX <= rightRect.right &&
          e.clientY >= rightRect.top &&
          e.clientY <= rightRect.bottom;

        if (inLeft && !dpadLeft.classList.contains('is-pressed')) {
          dpadRight.classList.remove('is-pressed');
          handlers.onTouchMove('right', false);
          dpadLeft.classList.add('is-pressed');
          handlers.onTouchMove('left', true);
        } else if (inRight && !dpadRight.classList.contains('is-pressed')) {
          dpadLeft.classList.remove('is-pressed');
          handlers.onTouchMove('left', false);
          dpadRight.classList.add('is-pressed');
          handlers.onTouchMove('right', true);
        }
      });
      const stopSlide = () => {
        if (!slidingHorizontal) return;
        slidingHorizontal = false;
        if (dpadLeft && dpadLeft.classList.contains('is-pressed')) {
          dpadLeft.classList.remove('is-pressed');
          handlers.onTouchMove('left', false);
        }
        if (dpadRight && dpadRight.classList.contains('is-pressed')) {
          dpadRight.classList.remove('is-pressed');
          handlers.onTouchMove('right', false);
        }
      };
      dpadCluster.addEventListener('pointerup', stopSlide);
      dpadCluster.addEventListener('pointercancel', stopSlide);
    }
    bindHoldButton(dpadUp, () => handlers.onTouchSwitchLane(-1));
    bindHoldButton(dpadDown, () => handlers.onTouchSwitchLane(1));
    bindHoldButton(
      touchCastBtn,
      () => handlers.onTouchCastStart(),
      () => handlers.onTouchCastEnd()
    );
    bindHoldButton(touchReleaseBtn, () => handlers.onTouchRelease());
    bindHoldButton(touchAnchorBtn, () => handlers.onAnchorToggle());

    function clearTouchVisuals() {
      for (const el of [
        dpadUp,
        dpadDown,
        dpadLeft,
        dpadRight,
        touchCastBtn,
        touchReleaseBtn,
        touchAnchorBtn,
      ]) {
        if (el) el.classList.remove('is-pressed');
      }
    }

    function renderMuteIcon(muted) {
      if (lastRenderedMuted === muted) return;
      lastRenderedMuted = muted;
      muteBtn.setAttribute(
        'aria-label',
        muted ? 'Unmute audio (M)' : 'Mute audio (M)'
      );
      muteBtn.setAttribute('title', muted ? 'Unmute [M]' : 'Mute [M]');
      muteIconSvg.innerHTML = muted
        ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.2"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>'
        : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.2"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
    }

    function renderTitle({
      selectedLevel,
      bestTimes,
      dailyConfig,
      dailyBestScore,
      dailyBestTime,
      dailyLeaderboard,
      callsign,
    }) {
      const isDaily = selectedLevel === CS.DAILY_CHALLENGE_LEVEL_ID;
      startBtn.textContent = isDaily
        ? 'Start Daily Run'
        : `Start Level ${selectedLevel}`;

      levelGrid.innerHTML = '';
      for (const lvl of CS.LEVELS) {
        const active = selectedLevel === lvl.id;
        const best = bestTimes[lvl.id];

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `level-option ${active ? 'is-active' : ''}`;
        btn.addEventListener('click', () => handlers.onSelectLevel(lvl.id));

        const top = document.createElement('div');
        top.className = 'level-option-top';

        const titleSpan = document.createElement('span');
        titleSpan.className = 'font-display level-option-title';
        titleSpan.textContent = `Level ${lvl.id}`;
        top.appendChild(titleSpan);

        if (best !== undefined) {
          const bestSpan = document.createElement('span');
          bestSpan.className = 'font-mono-tabular level-option-best';
          bestSpan.textContent = `Best ${best.toFixed(1)}s`;
          top.appendChild(bestSpan);
        }

        const nameDiv = document.createElement('div');
        nameDiv.className = 'level-option-name';
        nameDiv.textContent = lvl.name;

        btn.appendChild(top);
        btn.appendChild(nameDiv);
        levelGrid.appendChild(btn);
      }

      dailyCard.className = `daily-card ${isDaily ? 'is-active' : ''}`;
      dailySeedPill.textContent = `${dailyConfig.dailyDateKey} · ${dailyConfig.dailySeedCode}`;
      dailyName.textContent = dailyConfig.name;

      if (callsignInput.value !== callsign) {
        callsignInput.value = callsign;
      }

      dailyStats.innerHTML = '';
      if (dailyBestScore > 0) {
        const highEl = document.createElement('span');
        highEl.className = 'daily-high';
        highEl.textContent = `High ${dailyBestScore} pts`;
        dailyStats.appendChild(highEl);

        if (dailyBestTime > 0) {
          const timeEl = document.createElement('span');
          timeEl.className = 'daily-time';
          timeEl.textContent = `${dailyBestTime.toFixed(1)}s`;
          dailyStats.appendChild(timeEl);
        }
      } else {
        const unclaimed = document.createElement('span');
        unclaimed.className = 'daily-unclaimed';
        unclaimed.textContent = 'Unclaimed today';
        dailyStats.appendChild(unclaimed);
      }

      if (dailyLeaderboard.length > 0) {
        dailyTopRuns.classList.remove('hidden');
        dailyTopRuns.innerHTML = '';

        const label = document.createElement('span');
        label.className = 'daily-top-label';
        label.textContent = 'Top Runs:';
        dailyTopRuns.appendChild(label);

        dailyLeaderboard.slice(0, 3).forEach((entry, idx) => {
          const item = document.createElement('span');
          item.className = 'font-mono-tabular daily-top-entry';
          item.textContent = `#${idx + 1} ${entry.playerName} `;

          const scoreSpan = document.createElement('span');
          scoreSpan.className = 'daily-top-score';
          scoreSpan.textContent = String(entry.score);
          item.appendChild(scoreSpan);

          dailyTopRuns.appendChild(item);
        });
      } else {
        dailyTopRuns.classList.add('hidden');
      }
    }

    function renderHud(hud, muted) {
      hudLevelKicker.textContent = hud.isDailyChallenge
        ? `Daily ${hud.dailyDateKey || ''} · Seams`
        : `Level ${hud.levelId} · Seams`;
      hudSeams.textContent = `${hud.lockedCount} / ${hud.totalSlots}`;
      if (seamsProgressFill) {
        const seamsPct = Math.max(
          0,
          Math.min(100, (hud.lockedCount / Math.max(1, hud.totalSlots)) * 100)
        );
        seamsProgressFill.style.width = `${seamsPct}%`;
      }

      const spoolPct = Math.max(
        0,
        Math.min(100, (hud.spool / Math.max(1, hud.maxSpool)) * 100)
      );
      const lowSpool = spoolPct <= 25;
      const criticalSpool = spoolPct < 20;

      if (spoolPct !== lastSpoolPct) {
        lastSpoolPct = spoolPct;
        window.clearTimeout(ghostTimerId);
        ghostTimerId = window.setTimeout(() => {
          ghostWidth = spoolPct;
          spoolGhost.style.width = `${Math.max(spoolPct, ghostWidth)}%`;
        }, 260);
      }

      const healthPct =
        typeof hud.spoolHealthPct === 'number'
          ? hud.spoolHealthPct
          : Math.round(spoolPct);
      hudSpool.textContent = `${Math.round(hud.spool)}m · ${healthPct}%`;
      hudSpool.className = `font-mono-tabular spool-value ${
        lowSpool ? 'is-low' : ''
      } ${criticalSpool ? 'is-critical' : ''}`.trim();
      if (spoolTrack) {
        spoolTrack.classList.toggle('is-critical', criticalSpool);
      }
      spoolGhost.style.width = `${Math.max(spoolPct, ghostWidth)}%`;
      spoolFill.style.width = `${spoolPct}%`;
      spoolFill.className = `spool-fill ${lowSpool ? 'is-low' : ''} ${
        criticalSpool ? 'is-critical' : ''
      }`.trim();

      if (hudScore) {
        const scoreVal = typeof hud.score === 'number' ? hud.score : 0;
        hudScore.textContent = String(scoreVal);
        if (lastRenderedScore >= 0 && scoreVal > lastRenderedScore) {
          hudScore.classList.add('is-bump');
          window.clearTimeout(scoreBumpTimer);
          scoreBumpTimer = window.setTimeout(() => {
            hudScore.classList.remove('is-bump');
          }, 240);
        }
        lastRenderedScore = scoreVal;
      }

      const windAbs = Math.round(Math.abs(hud.windForce));
      const windDir = hud.windForce >= 0 ? '→' : '←';
      hudWind.textContent = `${windDir} ${windAbs} kt`;
      hudTime.textContent = `${hud.elapsed.toFixed(0)}s`;

      if (hudLiveStatus && hud.liveStatus) {
        hudLiveStatus.textContent = hud.liveStatus.label;
        hudLiveStatus.className = `font-mono-tabular hud-live-status is-${hud.liveStatus.code}`;
      }

      if (anchorBtn) {
        anchorBtn.classList.toggle('is-anchored', Boolean(hud.anchored));
        anchorBtn.setAttribute('aria-pressed', hud.anchored ? 'true' : 'false');
        anchorBtn.textContent = hud.anchored
          ? `Axe ${(hud.anchorTimer || 0).toFixed(1)}s`
          : 'Axe [E]';
      }
      if (touchAnchorBtn) {
        touchAnchorBtn.classList.toggle('is-anchored', Boolean(hud.anchored));
        touchAnchorBtn.setAttribute(
          'aria-pressed',
          hud.anchored ? 'true' : 'false'
        );
        touchAnchorBtn.textContent = hud.anchored
          ? `${(hud.anchorTimer || 0).toFixed(1)}s`
          : 'Axe';
      }

      if (hud.laneCount > 1) {
        laneSwitcher.classList.remove('hidden');
        const labelsKey = hud.laneLabels.join('|');
        if (labelsKey !== lastLaneLabelsKey) {
          lastLaneLabelsKey = labelsKey;
          laneSwitcher.innerHTML = '';
          hud.laneLabels.forEach((label, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.tabIndex = -1;
            btn.className = 'lane-btn';
            btn.textContent = `[${idx + 1}] ${label}`;
            btn.addEventListener('click', (e) => {
              e.currentTarget.blur();
              handlers.onSelectLane(idx);
            });
            laneSwitcher.appendChild(btn);
          });
        }
        const laneBtns = laneSwitcher.children;
        for (let i = 0; i < laneBtns.length; i++) {
          laneBtns[i].classList.toggle('is-active', hud.activeLane === i);
        }
      } else {
        lastLaneLabelsKey = '';
        laneSwitcher.classList.add('hidden');
      }

      const latestSampleTime =
        hud.windHistory && hud.windHistory.length > 0
          ? hud.windHistory[hud.windHistory.length - 1].time
          : -1;
      if (
        latestSampleTime !== lastChartSampleTime ||
        hud.levelId !== lastChartLevelId ||
        hud.corniceWarning
      ) {
        lastChartSampleTime = latestSampleTime;
        lastChartLevelId = hud.levelId;
        windChart.update(hud);
      }

      if (
        weatherRadar &&
        (lastRadarTime < 0 ||
          hud.elapsed - lastRadarTime >= 0.24 ||
          hud.elapsed < lastRadarTime)
      ) {
        lastRadarTime = hud.elapsed;
        weatherRadar.update(hud);
      }
      renderMuteIcon(muted);

      const singleLane = hud.laneCount <= 1;
      if (dpadUp) dpadUp.classList.toggle('is-disabled', singleLane);
      if (dpadDown) dpadDown.classList.toggle('is-disabled', singleLane);

      if (hudAvalancheBanner) {
        const risk = hud.avalancheRisk;
        if (risk && risk.visible) {
          hudAvalancheBanner.classList.remove('hidden');
          hudAvalancheBanner.classList.toggle(
            'is-elevated',
            risk.level === 'elevated'
          );
          hudAvalancheBanner.classList.toggle(
            'is-critical',
            risk.level === 'critical'
          );
          if (hudAvalancheBadge) {
            hudAvalancheBadge.textContent =
              risk.level === 'critical'
                ? 'WALL COLLAPSE RISK'
                : 'AVALANCHE FORECAST';
          }
          if (hudAvalancheText) {
            hudAvalancheText.textContent = risk.message;
          }
          if (hudAvalancheMetrics) {
            const etaLabel =
              risk.soonestSurgeOffset <= 0.5
                ? 'NOW'
                : `+${risk.soonestSurgeOffset.toFixed(1)}s`;
            hudAvalancheMetrics.textContent = `${Math.round(
              risk.peakPredictedWind
            )} kt · ${risk.sustainedDurationSec.toFixed(1)}s · ${etaLabel}`;
          }
        } else {
          hudAvalancheBanner.classList.add('hidden');
          hudAvalancheBanner.classList.remove('is-elevated', 'is-critical');
        }
      }

      if (hudTensionAlert) {
        if (hud.tensionWarning) {
          hudTensionAlert.classList.remove('hidden');
          hudTensionAlert.classList.add('is-flashing');
          const pct = Math.min(120, Math.round((hud.threadTension || 0) * 100));
          if (hudTensionPct) hudTensionPct.textContent = `${pct}%`;
          if (hudTensionAlertText) {
            hudTensionAlertText.textContent = hud.corniceWarning
              ? 'SHEAR CORRIDOR TENSION — EASE OR DROP (X)'
              : 'TENSION OVER SAFE SHEAR LIMIT';
          }
        } else {
          hudTensionAlert.classList.add('hidden');
          hudTensionAlert.classList.remove('is-flashing');
        }
      }

      if (hud.anchored) {
        hudGuidance.textContent = `Ice Axe anchored (${(hud.anchorTimer || 0).toFixed(
          1
        )}s) · Holding position against gusts (-2.2m/s spool) · Press E / Shift to release`;
      } else if (hud.corniceWarning) {
        hudGuidance.textContent =
          'Snow cornice shearing — avoid slicing active threads!';
      } else if (hud.severeWind) {
        hudGuidance.textContent =
          'Severe wind gusts pushing bobbins — press E or Shift to plant Ice Axe anchor (-3m spool)';
      } else if (hud.levelId === 1 && hud.corniceGraceRemaining > 0) {
        hudGuidance.textContent = `Tutorial calm (${Math.ceil(
          hud.corniceGraceRemaining
        )}s) · Align bobbin & hold Space or Click to wind + into − (and − into +)`;
      } else if (hud.laneCount > 1) {
        hudGuidance.textContent =
          'Click a lane or press W / S to switch bobbins · Pair + with − in all 4 seam slots';
      } else {
        hudGuidance.textContent =
          'Align bobbin with floating block · Hold Space or Click to reel into opposite polarity slot';
      }
    }

    function createModalBtn(label, className, onClick, isStart = false) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `modal-btn ${className}`;
      btn.textContent = label;
      if (isStart) btn.dataset.start = 'true';
      btn.addEventListener('click', onClick);
      return btn;
    }

    function renderModal({
      phase,
      hud,
      hasNextLevel,
      isNewDailyBest,
      dailyRank,
      dailyLeaderboard,
    }) {
      if (phase !== 'paused' && phase !== 'gameover') {
        statusModal.classList.add('hidden');
        return;
      }

      statusModal.classList.remove('hidden');
      const isVictory = phase === 'gameover' && hud.outcome === 'victory';
      const isDefeat = phase === 'gameover' && hud.outcome === 'defeat';

      modalKicker.textContent = hud.isDailyChallenge
        ? `Daily ${hud.dailyDateKey || ''} · ${hud.levelName}`
        : `Level ${hud.levelId} · ${hud.levelName}`;

      if (hud.isDailyChallenge && hud.dailySeedCode) {
        modalSeedPill.textContent = hud.dailySeedCode;
        modalSeedPill.classList.remove('hidden');
      } else {
        modalSeedPill.classList.add('hidden');
      }

      modalTitle.textContent =
        phase === 'paused'
          ? 'Expedition Paused'
          : isVictory
          ? 'Icefield Bridged'
          : 'Spools Emptied';

      modalSubtitle.textContent =
        phase === 'paused'
          ? 'Thread tension held steady. Resume whenever ready.'
          : hud.outcomeReason;

      if (hud.isDailyChallenge && phase === 'gameover') {
        modalDailyBanner.classList.remove('hidden');
        modalDailyScore.textContent = `${hud.score} pts`;
        modalNewBest.classList.toggle('hidden', !(isNewDailyBest && isVictory));
        if (dailyRank !== null && isVictory) {
          modalRank.textContent = `Board Rank #${dailyRank}`;
          modalRank.classList.remove('hidden');
        } else {
          modalRank.classList.add('hidden');
        }
      } else {
        modalDailyBanner.classList.add('hidden');
      }

      modalSeams.textContent = `${hud.lockedCount}/${hud.totalSlots}`;
      modalMidLabel.textContent = isDefeat ? 'Shears' : 'Spool Left';
      modalMidVal.textContent = isDefeat
        ? String(hud.shearCount)
        : `${Math.round(hud.spool)}m`;
      modalMidVal.className = `font-mono-tabular modal-metric-val ${
        isVictory ? 'is-victory' : 'is-amber'
      }`;
      modalTime.textContent = `${hud.elapsed.toFixed(1)}s`;

      if (
        hud.isDailyChallenge &&
        phase === 'gameover' &&
        dailyLeaderboard.length > 0
      ) {
        modalLeaderboard.classList.remove('hidden');
        modalLeaderboardTitle.textContent = `Daily High Scores (${hud.dailyDateKey})`;
        modalLeaderboardList.innerHTML = '';

        dailyLeaderboard.slice(0, 4).forEach((entry, idx) => {
          const row = document.createElement('div');
          row.className = 'font-mono-tabular modal-leaderboard-row';

          const name = document.createElement('span');
          name.className = 'modal-leaderboard-name';
          name.textContent = `#${idx + 1} ${entry.playerName}`;

          const score = document.createElement('span');
          score.className = 'modal-leaderboard-score';
          score.textContent = `${entry.score} pts · ${entry.elapsed.toFixed(
            1
          )}s`;

          row.appendChild(name);
          row.appendChild(score);
          modalLeaderboardList.appendChild(row);
        });
      } else {
        modalLeaderboard.classList.add('hidden');
      }

      modalActions.innerHTML = '';
      if (phase === 'paused') {
        modalActions.appendChild(
          createModalBtn('Resume', 'modal-btn-primary', handlers.onResume)
        );
      }
      if (isVictory && hasNextLevel) {
        modalActions.appendChild(
          createModalBtn(
            'Next Level',
            'modal-btn-emerald',
            handlers.onNextLevel,
            true
          )
        );
      }
      if (isDefeat || (isVictory && !hasNextLevel)) {
        modalActions.appendChild(
          createModalBtn(
            isVictory ? 'Play Again' : 'Try Again',
            'modal-btn-primary',
            handlers.onRestart,
            true
          )
        );
      }
      if (phase === 'paused' || (isVictory && hasNextLevel)) {
        modalActions.appendChild(
          createModalBtn('Restart', 'modal-btn-secondary', handlers.onRestart)
        );
      }
      modalActions.appendChild(
        createModalBtn('Title', 'modal-btn-ghost', handlers.onBackToTitle)
      );
    }

    function sync(state) {
      const { phase } = state;
      document.body.dataset.state = phase;

      if (phase === 'title') {
        titleOverlay.classList.remove('hidden');
        gameHud.classList.add('hidden');
        renderTitle(state);
      } else if (phase === 'gallery') {
        titleOverlay.classList.add('hidden');
        gameHud.classList.add('hidden');
      } else {
        titleOverlay.classList.add('hidden');
        gameHud.classList.remove('hidden');
        renderHud(state.hud, state.muted);
      }

      renderModal(state);
    }

    return { sync, clearTouchVisuals };
  }

  CS.createUiController = createUiController;
})();
