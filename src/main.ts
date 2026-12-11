import type { Server } from 'node:http';

import { createApp } from './app.js';
import { createModules } from './bootstrap.js';
import { ConfigError, describeConfig, loadConfig, type AppConfig } from './config/index.js';
import { createDatabaseHandle } from './db/connection.js';
import { createLogger } from './shared/logger.js';

const SHUTDOWN_GRACE_MS = 10_000;

function loadConfigOrExit(): AppConfig {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = loadConfigOrExit();
const logger = createLogger({ level: config.logLevel, service: 'bonus-review-tool', env: config.env });

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'uncaught exception');
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection');
  process.exit(1);
});

logger.info({ config: describeConfig(config) }, 'starting');

const databaseUrl = config.db.urls[config.db.dialect];
if (databaseUrl === undefined) {
  throw new Error('database URL missing');
}
const database = createDatabaseHandle(config.db.dialect, databaseUrl);
const { modules, health } = createModules({ config, database, logger });
const app = createApp({ config, logger, modules, health });
const server: Server = app.listen(config.port, (error?: Error) => {
  if (error !== undefined) {
    logger.fatal({ err: error, port: config.port }, 'could not listen');
    process.exit(1);
  }
  logger.info({ port: config.port }, 'listening');
});

let stopping = false;
function shutdown(signal: string): void {
  if (stopping) {
    return;
  }
  stopping = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => {
    logger.error('graceful shutdown timed out');
    process.exit(1);
  }, SHUTDOWN_GRACE_MS).unref();
  server.close(() => {
    database
      .close()
      .catch((error: unknown) => {
        logger.error({ err: error }, 'closing database pools failed');
      })
      .finally(() => {
        logger.info('stopped');
        process.exit(0);
      });
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
