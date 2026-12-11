import { MySqlContainer } from '@testcontainers/mysql';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

import { createDatabaseHandle } from '../../src/db/connection.js';
import { createMigrator } from '../../src/db/migrator.js';
import type { Dialect } from '../../src/shared/types.js';
import { MYSQL_IMAGE, POSTGRES_IMAGE } from '../helpers/images.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrls: Record<Dialect, string>;
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [mysql, postgres] = await Promise.all([
    new MySqlContainer(MYSQL_IMAGE).withDatabase('bonuses').start(),
    new PostgreSqlContainer(POSTGRES_IMAGE).withDatabase('bonuses').start(),
  ]);
  const urls: Record<Dialect, string> = {
    mysql: `${mysql.getConnectionUri()}?allowPublicKeyRetrieval=true`,
    postgres: postgres.getConnectionUri(),
  };
  for (const [dialect, url] of Object.entries(urls) as [Dialect, string][]) {
    const handle = createDatabaseHandle(dialect, url, { poolSize: 1 });
    try {
      await createMigrator(handle).up();
    } finally {
      await handle.close();
    }
  }
  project.provide('databaseUrls', urls);
  return async () => {
    await Promise.all([mysql.stop(), postgres.stop()]);
  };
}
