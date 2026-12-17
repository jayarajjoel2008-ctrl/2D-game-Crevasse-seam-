(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const DAILY_STORAGE_KEY = 'crevasse_seam_daily_scores_v1';
  const CALLSIGN_STORAGE_KEY = 'crevasse_seam_callsign_v1';
  const BEST_TIMES_KEY = 'crevasse_seam_best_times_v1';

  function loadBestTimes() {
    try {
      const raw = localStorage.getItem(BEST_TIMES_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveBestTime(levelId, elapsed) {
    const current = loadBestTimes();
    if (current[levelId] === undefined || elapsed < current[levelId]) {
      current[levelId] = elapsed;
      try {
        localStorage.setItem(BEST_TIMES_KEY, JSON.stringify(current));
      } catch {
        // Ignore storage quota errors
      }
    }
    return current;
  }

  function loadCallsign() {
    try {
      return localStorage.getItem(CALLSIGN_STORAGE_KEY) || 'Alpine Climber';
    } catch {
      return 'Alpine Climber';
    }
  }

  function saveCallsign(name) {
    const cleaned =
      String(name || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 24) || 'Alpine Climber';
    try {
      localStorage.setItem(CALLSIGN_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage quota errors
    }
    return cleaned;
  }

  function readAllLocalDaily() {
    try {
      const raw = localStorage.getItem(DAILY_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  function loadLocalDailyBest(dateKey) {
    const all = readAllLocalDaily();
    return all[dateKey] || { bestScore: 0, bestTime: 0, entries: [] };
  }

  function recordLocalDailyScore(entry) {
    const all = readAllLocalDaily();
    const prev = all[entry.dateKey] || { bestScore: 0, bestTime: 0, entries: [] };
    const isNewBest = entry.score > prev.bestScore;

    const fullEntry = {
      ...entry,
      id: `local-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    const entries = [...prev.entries, fullEntry]
      .sort((a, b) => b.score - a.score || a.elapsed - b.elapsed)
      .slice(0, 10);

    const next = {
      bestScore: Math.max(prev.bestScore, entry.score),
      bestTime:
        prev.bestTime === 0
          ? entry.elapsed
          : Math.min(prev.bestTime, entry.elapsed),
      entries,
    };

    all[entry.dateKey] = next;
    try {
      localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore storage quota errors
    }

    const rankIdx = entries.findIndex((item) => item.id === fullEntry.id);
    return {
      record: next,
      isNewBest,
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
    };
  }

  async function fetchRemoteDailyLeaderboard(dateKey) {
    if (
      typeof window === 'undefined' ||
      typeof fetch !== 'function' ||
      window.location.protocol === 'file:'
    ) {
      return null;
    }
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`/api/daily?date=${encodeURIComponent(dateKey)}`, {
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const data = await res.json();
      return data && Array.isArray(data.scores) ? data.scores : null;
    } catch {
      return null;
    }
  }

  async function submitRemoteDailyScore(payload) {
    if (
      typeof window === 'undefined' ||
      typeof fetch !== 'function' ||
      window.location.protocol === 'file:'
    ) {
      return null;
    }
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2000);
      const res = await fetch('/api/daily/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !Array.isArray(data.scores)) return null;
      return {
        scores: data.scores,
        rank: typeof data.rank === 'number' ? data.rank : 1,
      };
    } catch {
      return null;
    }
  }

  CS.loadBestTimes = loadBestTimes;
  CS.saveBestTime = saveBestTime;
  CS.loadCallsign = loadCallsign;
  CS.saveCallsign = saveCallsign;
  CS.loadLocalDailyBest = loadLocalDailyBest;
  CS.recordLocalDailyScore = recordLocalDailyScore;
  CS.fetchRemoteDailyLeaderboard = fetchRemoteDailyLeaderboard;
  CS.submitRemoteDailyScore = submitRemoteDailyScore;
})();
