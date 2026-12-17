import type { Request, Response } from 'express';
import { dailyScoreStore } from '../database/dailyStore.ts';
import {
  getUtcDateKey,
  validateDailyScoreSubmission,
} from '../models/dailyScoreModel.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getDailyLeaderboard(req: Request, res: Response): void {
  const queryDate = typeof req.query.date === 'string' ? req.query.date : '';
  const dateKey = DATE_RE.test(queryDate) ? queryDate : getUtcDateKey();

  res.json({
    dateKey,
    scores: dailyScoreStore.getScores(dateKey),
  });
}

export function submitDailyScore(req: Request, res: Response): void {
  const parsed = validateDailyScoreSubmission(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const result = dailyScoreStore.addScore(parsed.value);
  res.status(201).json({
    dateKey: parsed.value.dateKey,
    ...result,
  });
}
