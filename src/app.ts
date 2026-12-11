import path from 'node:path';

import express, { type Express } from 'express';

import type { AppConfig } from './config/index.js';
import { jsonOnly, originCheck } from './middlewares/api-write-guards.js';
import { cors } from './middlewares/cors.js';
import { errorHandler, notFound } from './middlewares/errors.js';
import { httpLogger, mountPath } from './middlewares/http-logger.js';
import { requestId } from './middlewares/request-id.js';
import { securityHeaders } from './middlewares/security-headers.js';
import { createHealthModule, type HealthCheck } from './modules/health/index.js';
import type { ModuleRouter } from './shared/http.js';
import { type IdGenerator, newId } from './shared/ids.js';
import type { Logger } from './shared/logger.js';

export const PUBLIC_DIR = path.resolve(import.meta.dirname, '..', 'public');

export interface AppDeps {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly modules: readonly ModuleRouter[];
  readonly health: readonly HealthCheck[];
  readonly newId?: IdGenerator;
  readonly publicDir?: string;
  readonly healthCheckTimeoutMs?: number;
}

export function createApp(deps: AppDeps): Express {
  const { config, logger } = deps;
  const origins = config.http.appOrigins;
  const app = express();

  app.disable('x-powered-by');
  // Express matches routes case-insensitively by default, so /API/... would reach the handlers
  // while path-prefix checks for /api/ did not apply (review 2).
  app.set('case sensitive routing', true);
  app.set('trust proxy', config.http.trustProxy);

  app.use(requestId(deps.newId ?? newId));
  app.use(httpLogger(logger));
  app.use(securityHeaders({ hsts: config.env === 'production' }));
  app.use(cors(origins));
  app.use(originCheck(origins));
  app.use(jsonOnly);
  app.use(express.json({ limit: '10kb' }));

  app.use(
    express.static(deps.publicDir ?? PUBLIC_DIR, {
      dotfiles: 'ignore',
      index: 'index.html',
      redirect: false,
    }),
  );

  const health = createHealthModule({
    checks: deps.health,
    ...(deps.healthCheckTimeoutMs === undefined ? {} : { checkTimeoutMs: deps.healthCheckTimeoutMs }),
    flags: { dialect: config.db.dialect },
  });
  app.use(health.router);
  for (const module of deps.modules) {
    app.use(module.basePath, mountPath(module.basePath), module.router);
  }

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
