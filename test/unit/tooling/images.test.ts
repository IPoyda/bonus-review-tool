import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { MYSQL_IMAGE, POSTGRES_IMAGE } from '../../helpers/images.js';

const DIGEST = /@sha256:[0-9a-f]{64}$/;

describe('database images', () => {
  const compose = readFileSync('docker-compose.yml', 'utf8');

  it('Testcontainers uses exactly the MySQL image pinned in docker-compose.yml', () => {
    expect(MYSQL_IMAGE).toMatch(DIGEST);
    expect(compose).toContain(`image: ${MYSQL_IMAGE}`);
  });

  it('AC-017.4: PostgreSQL runs only in the integration suite, pinned by digest (ADR-0007 amendment)', () => {
    expect(POSTGRES_IMAGE).toMatch(/^postgres:16-alpine@sha256:[0-9a-f]{64}$/);
    expect(compose).not.toMatch(/image:\s*postgres/);
    expect(compose).not.toMatch(/POSTGRES_URL|profiles:/);
  });
});
