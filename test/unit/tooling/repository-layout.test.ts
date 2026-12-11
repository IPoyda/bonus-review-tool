import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).trim().split('\n');
const eslint = new ESLint();

describe('AC-001.5: the prototype lives only in legacy/, outside build, lint and image', () => {
  it.each(['server.txt', 'setup.sql', 'README.txt', '.replit'])('%s exists only under legacy/', (name) => {
    const copies = tracked.filter((file) => file === name || file.endsWith(`/${name}`));
    expect(copies).toEqual([`legacy/${name}`]);
  });

  it('is not compiled', () => {
    const build = JSON.parse(readFileSync('tsconfig.build.json', 'utf8')) as { include: string[] };
    const base = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as { exclude: string[] };
    expect(build.include).toEqual(['src/**/*.ts']);
    expect(base.exclude).toContain('legacy');
  });

  it('is not linted', async () => {
    for (const file of tracked.filter((f) => f.startsWith('legacy/'))) {
      expect(await eslint.isPathIgnored(file), file).toBe(true);
    }
  });

  it('is not sent to the Docker build context', () => {
    const rules = readFileSync('.dockerignore', 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(rules[0]).toBe('**');
    expect(rules.filter((line) => line.startsWith('!legacy'))).toEqual([]);
  });
});

describe('AC-002.2: only src/config reads process.env', () => {
  const lint = async (filePath: string) => {
    const [result] = await eslint.lintText('export const value = process.env.SESSION_SECRET;\n', {
      filePath,
    });
    return (result?.messages ?? []).map((m) => m.ruleId);
  };

  it('lint rejects process.env in a module', async () => {
    expect(await lint('src/shared/money.ts')).toContain('no-restricted-properties');
  }, 60_000);

  it('lint allows process.env in src/config', async () => {
    expect(await lint('src/config/index.ts')).not.toContain('no-restricted-properties');
  }, 60_000);

  it('no source file outside src/config reads process.env', () => {
    const readers = tracked.filter(
      (file) =>
        file.startsWith('src/') &&
        !file.startsWith('src/config/') &&
        file.endsWith('.ts') &&
        readFileSync(file, 'utf8').includes('process.env'),
    );
    expect(readers).toEqual([]);
  });
});
