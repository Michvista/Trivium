import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { requestLog } from './common/errors.filter.js';
import type { Config } from './config.js';

/** The mini app is served from here, so it shares an origin with the API it calls. */
const MINI_BUILD = resolve(import.meta.dirname, '../../mini/dist');

export async function createApp(config: Config): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config), {
    rawBody: true, // webhook signatures cover the exact bytes
    logger: config.NODE_ENV === 'test' ? false : ['log', 'warn', 'error'],
  });
  app.enableShutdownHooks();
  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(requestLog);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  // Uploads go straight from the web page to storage. A bucket needs the same rule in its own settings.
  app.use('/api/storage', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', config.WEB_URL);
    res.setHeader('Access-Control-Allow-Methods', 'PUT');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });
  if (existsSync(MINI_BUILD)) app.useStaticAssets(MINI_BUILD, { prefix: '/app' });
  return app;
}
