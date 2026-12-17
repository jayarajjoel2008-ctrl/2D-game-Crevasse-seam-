export interface DailyScoreRecord {
  id: string;
  dateKey: string;
  playerName: string;
  score: number;
  elapsed: number;
  spoolRemaining: number;
  shearCount: number;
  createdAt: string;
}

export interface LocalDailyBest {
  bestScore: number;
  bestTime: number;
  entries: DailyScoreRecord[];
}

const DAILY_STORAGE_KEY = 'crevasse_seam_daily_scores_v1';
const CALLSIGN_STORAGE_KEY = 'crevasse_seam_callsign_v1';

export function loadCallsign(): string {
  try {
    return localStorage.getItem(CALLSIGN_STORAGE_KEY) || 'Alpine Climber';
  } catch {
    return 'Alpine Climber';
  }
}

export function saveCallsign(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Alpine Climber';
  try {
    localStorage.setItem(CALLSIGN_STORAGE_KEY, cleaned);
  } catch {
    // Ignore storage errors
  }
  return cleaned;
}

function readAllLocalDaily(): Record<string, LocalDailyBest> {
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function loadLocalDailyBest(dateKey: string): LocalDailyBest {
  const all = readAllLocalDaily();
  return all[dateKey] ?? { bestScore: 0, bestTime: 0, entries: [] };
}

export function recordLocalDailyScore(
  entry: Omit<DailyScoreRecord, 'id' | 'createdAt'>
): { record: LocalDailyBest; isNewBest: boolean } {
  const all = readAllLocalDaily();
  const prev = all[entry.dateKey] ?? { bestScore: 0, bestTime: 0, entries: [] };
  const isNewBest = entry.score > prev.bestScore;

  const fullEntry: DailyScoreRecord = {
    ...entry,
    id: `local-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
  };

  const entries = [...prev.entries, fullEntry]
    .sort((a, b) => b.score - a.score || a.elapsed - b.elapsed)
    .slice(0, 10);

  const next: LocalDailyBest = {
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
  return { record: next, isNewBest };
}

export async function fetchRemoteDailyLeaderboard(
  dateKey: string
): Promise<DailyScoreRecord[] | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`/api/daily?date=${encodeURIComponent(dateKey)}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { scores?: DailyScoreRecord[] };
    return Array.isArray(data.scores) ? data.scores : null;
  } catch {
    return null;
  }
}

export async function submitRemoteDailyScore(
  payload: Omit<DailyScoreRecord, 'id' | 'createdAt'>
): Promise<{ scores: DailyScoreRecord[]; rank: number } | null> {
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
    const data = (await res.json()) as {
      scores?: DailyScoreRecord[];
      rank?: number;
    };
    if (!Array.isArray(data.scores)) return null;
    return {
      scores: data.scores,
      rank: typeof data.rank === 'number' ? data.rank : 1,
    };
  } catch {
    return null;
  }
}
