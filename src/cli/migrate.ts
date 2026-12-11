import { parseArgs } from 'node:util';

import { ConfigError, loadDatabaseUrls } from '../config/index.js';
import { createDatabaseHandle, ping } from '../db/connection.js';
import { createMigrator } from '../db/migrator.js';
import { seed } from '../db/seeds/seed.js';
import { DIALECTS, type Dialect } from '../shared/types.js';

const CONNECT_ATTEMPTS = 30;

function fail(message: string, code: number): never {
  console.error(`migrate: ${message}`);
  process.exit(code);
}

const { values } = parseArgs({
  options: {
    all: { type: 'boolean', default: false },
    dialect: { type: 'string' },
    seed: { type: 'boolean', default: false },
    status: { type: 'boolean', default: false },
  },
});

const dialects: Dialect[] = values.all
  ? [...DIALECTS]
  : DIALECTS.filter((dialect) => dialect === values.dialect);
if (dialects.length === 0) {
  fail('use --all or --dialect postgres|mysql', 2);
}

let urls;
try {
  urls = loadDatabaseUrls();
} catch (error) {
  fail(error instanceof ConfigError ? error.message : String(error), 2);
}

for (const dialect of dialects) {
  const url = urls[dialect];
  if (url === undefined) {
    fail(`${dialect === 'mysql' ? 'MYSQL_URL' : 'POSTGRES_URL'} is required for ${dialect}`, 2);
  }
  const handle = createDatabaseHandle(dialect, url, { poolSize: 2 });
  try {
    for (let attempt = 1; (await ping(handle)) === 'down'; attempt += 1) {
      if (attempt >= CONNECT_ATTEMPTS) {
        throw new Error(`${dialect} is not reachable`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const migrator = createMigrator(handle);
    if (values.status) {
      const { applied, pending } = await migrator.status();
      console.log(`${dialect}: ${String(applied.length)} applied, ${String(pending.length)} pending`);
      for (const m of pending) {
        console.log(`  pending ${String(m.version).padStart(4, '0')}_${m.name}`);
      }
      continue;
    }
    const ran = await migrator.up();
    console.log(`${dialect}: applied ${String(ran.length)} migration(s)`);
    for (const m of ran) {
      console.log(`  ${String(m.version).padStart(4, '0')}_${m.name}`);
    }
    if (values.seed) {
      const { inserted } = await seed(handle);
      console.log(`${dialect}: seeded ${JSON.stringify(inserted)}`);
    }
  } catch (error) {
    console.error(`migrate: ${dialect} failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    break;
  } finally {
    await handle.close();
  }
}
