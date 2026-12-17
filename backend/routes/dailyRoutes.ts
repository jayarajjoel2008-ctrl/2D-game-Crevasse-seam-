import { Router } from 'express';
import {
  getDailyLeaderboard,
  submitDailyScore,
} from '../controllers/dailyController.ts';

export const dailyRouter = Router();

dailyRouter.get('/daily', getDailyLeaderboard);
dailyRouter.post('/daily/scores', submitDailyScore);
