import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express, { type NextFunction, type Request, type Response } from 'express';

import { HttpError } from '../utils/http.js';
import { miniAppRouter } from './routes/miniApp.js';
import { repostsRouter } from './routes/reposts.js';
import { trackRouter } from './routes/track.js';
import { vkOAuthRouter } from './routes/vkOAuth.js';

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/mini-app/reposts', repostsRouter);
  app.use('/api/mini-app', miniAppRouter);
  app.use('/api/track', trackRouter);
  app.use('/api/vk', vkOAuthRouter);

  const clientDist = fileURLToPath(new URL('../../../client/dist', import.meta.url));

  if (existsSync(clientDist)) {
    app.use(
      '/mini-app',
      express.static(clientDist, { index: 'index.html', redirect: false })
    );

    app.use('/mini-app', (req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }

      res.sendFile(path.join(clientDist, 'index.html'));
    });

    app.use(
      '/track',
      express.static(clientDist, { index: 'index.html', redirect: false })
    );

    app.use('/track', (req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }

      res.sendFile(path.join(clientDist, 'index.html'));
    });

    app.get('/', (_req, res) => {
      res.redirect('/mini-app/');
    });
  }

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }

    console.error(
      'Необработанная ошибка:',
      error instanceof Error ? error.name : 'unknown'
    );

    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  });

  return app;
}
