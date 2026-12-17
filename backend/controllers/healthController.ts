import type { Request, Response } from 'express';

/**
 * Returns service readiness metadata for backend health checks.
 */
export function getHealth(_req: Request, res: Response): void {
  res.json({
    status: 'ok',
    service: 'crevasse-seam-backend',
    timestamp: new Date().toISOString(),
  });
}
