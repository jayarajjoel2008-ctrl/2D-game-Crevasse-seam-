import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DailyScoreStore } from './dailyStore.ts';
import { validateDailyScoreSubmission } from '../models/dailyScoreModel.ts';

test('validateDailyScoreSubmission normalizes valid input and rejects invalid numbers', () => {
  const ok = validateDailyScoreSubmission({
    dateKey: '2026-12-17',
    playerName: '  Ice   Fox  ',
    score: 2650.4,
    elapsed: 34.567,
    spoolRemaining: 55.2,
    shearCount: 0,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.playerName, 'Ice Fox');
    assert.equal(ok.value.score, 2650);
    assert.equal(ok.value.elapsed, 34.57);
  }

  const bad = validateDailyScoreSubmission({
    dateKey: '2026-12-17',
    playerName: 'Tester',
    score: -10,
    elapsed: 12,
  });
  assert.equal(bad.ok, false);
});

test('DailyScoreStore ranks entries by highest score then fastest elapsed time', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crevasse-daily-'));
  const storePath = path.join(tmpDir, 'scores.json');

  try {
    const store = new DailyScoreStore(storePath);
    store.addScore({
      dateKey: '2026-12-17',
      playerName: 'Alpha',
      score: 2200,
      elapsed: 48.0,
      spoolRemaining: 40,
      shearCount: 1,
    });
    const second = store.addScore({
      dateKey: '2026-12-17',
      playerName: 'Bravo',
      score: 2600,
      elapsed: 36.2,
      spoolRemaining: 62,
      shearCount: 0,
    });
    const tie = store.addScore({
      dateKey: '2026-12-17',
      playerName: 'Charlie',
      score: 2600,
      elapsed: 31.5,
      spoolRemaining: 60,
      shearCount: 0,
    });

    assert.equal(second.rank, 1);
    assert.equal(tie.rank, 1);
    const list = store.getScores('2026-12-17');
    assert.deepEqual(
      list.map((e) => e.playerName),
      ['Charlie', 'Bravo', 'Alpha']
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
