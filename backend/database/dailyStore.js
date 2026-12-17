const fs = require('node:fs');
const path = require('node:path');

const MAX_ENTRIES_PER_DAY = 20;

class DailyScoreStore {
  constructor(
    filePath = path.resolve(__dirname, 'daily-scores.json')
  ) {
    this.filePath = filePath;
    this.cache = null;
  }

  load() {
    if (this.cache) return this.cache;
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cache = parsed;
          return this.cache;
        }
      }
    } catch {
      // Fall back to empty store on parse/read failure
    }
    this.cache = {};
    return this.cache;
  }

  persist(data) {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // Ignore write failures on read-only filesystems
    }
  }

  getScores(dateKey) {
    const data = this.load();
    return (data[dateKey] || []).slice();
  }

  addScore(submission) {
    const data = this.load();
    const list = (data[submission.dateKey] || []).slice();
    const entry = {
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

const dailyScoreStore = new DailyScoreStore();

module.exports = {
  DailyScoreStore,
  dailyScoreStore,
};
