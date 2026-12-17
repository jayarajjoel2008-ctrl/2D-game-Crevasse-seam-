import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { healthRouter } from '../routes/healthRoutes.ts';
import { dailyRouter } from '../routes/dailyRoutes.ts';

/**
 * Builds the Express application serving API routes and, when built,
 * the compiled frontend bundle from dist/.
 */
export function createApp() {
  const app = express();
  app.use(express.json());

  app.use('/api', healthRouter);
  app.use('/api', dailyRouter);

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
