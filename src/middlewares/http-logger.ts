import type { RequestHandler } from 'express';

import type { Logger } from '../shared/logger.js';

export function mountPath(path: string): RequestHandler {
  return (_req, res, next) => {
    res.locals.mountPath = path;
    next();
  };
}

export function httpLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const routePath: unknown = (req.route as { path?: unknown } | undefined)?.path;
      const mountPath = typeof res.locals.mountPath === 'string' ? res.locals.mountPath : '';
      const route = typeof routePath === 'string' ? `${mountPath}${routePath}` : '(no route)';
      const status = res.statusCode;
      const entry = {
        requestId: req.requestId,
        userId: req.principal?.userId,
        method: req.method,
        route,
        status,
        durationMs: Number((process.hrtime.bigint() - started) / 1_000_000n),
      };
      if (status >= 500) {
        logger.error(entry, 'request failed');
      } else {
        logger.info(entry, 'request completed');
      }
    });
    next();
  };
}
