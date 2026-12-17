import fs from 'node:fs';
import path from 'node:path';
import type {
  DailyScoreEntry,
  DailyScoreSubmission,
} from '../models/dailyScoreModel.ts';

type StoreMap = Record<string, DailyScoreEntry[]>;

const MAX_ENTRIES_PER_DAY = 20;

export class DailyScoreStore {
  private readonly filePath: string;
  private cache: StoreMap | null = null;

  constructor(filePath = path.resolve(process.cwd(), 'backend/database/daily-scores.json')) {
    this.filePath = filePath;
  }

  private load(): StoreMap {
    if (this.cache) return this.cache;
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cache = parsed as StoreMap;
          return this.cache;
        }
      }
    } catch {
      // Fall back to empty store if file cannot be read
    }
    this.cache = {};
    return this.cache;
  }

  private persist(data: StoreMap): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // Ignore write errors in read-only environments
    }
  }

  public getScores(dateKey: string): DailyScoreEntry[] {
    const data = this.load();
    return (data[dateKey] ?? []).slice();
  }

  public addScore(submission: DailyScoreSubmission): {
    entry: DailyScoreEntry;
    scores: DailyScoreEntry[];
    rank: number;
  } {
    const data = this.load();
    const list = (data[submission.dateKey] ?? []).slice();
    const entry: DailyScoreEntry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      ...submission,
      createdAt: new Date().toISOString(),
    };

    list.push(entry);
    list.sort((a, b) => b.score - a.score || a.elapsed - b.elapsed);

    const trimmed = list.slice(0, MAX_ENTRIES_PER_DAY);
    data[submission.dateKey] = trimmed;
    this.persist(data);

    const rankIdx = trimmed.findIndex((item) => item.id === entry.id);
    return {
      entry,
      scores: trimmed.slice(),
      rank: rankIdx >= 0 ? rankIdx + 1 : trimmed.length + 1,
    };
  }
}

export const dailyScoreStore = new DailyScoreStore();
