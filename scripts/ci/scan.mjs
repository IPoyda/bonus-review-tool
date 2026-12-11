#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { TOOLS } from './tools.mjs';

const repo = process.cwd();
const trivyCache = ['-v', 'brt-trivy-cache:/root/.cache/trivy'];

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  return result.status ?? 1;
}

const docker = (args) => run('docker', ['run', '--rm', ...args]);

const scans = {
  secrets: () =>
    docker([
      '-v',
      `${repo}:/repo:ro`,
      TOOLS.gitleaks,
      'git',
      '/repo',
      '--redact',
      '--no-banner',
      '--exit-code',
      '1',
    ]),
  fs: () =>
    docker([
      ...trivyCache,
      '-v',
      `${repo}:/src:ro`,
      TOOLS.trivy,
      'fs',
      '--scanners',
      'vuln,misconfig,secret',
      '--severity',
      'HIGH,CRITICAL',
      '--ignorefile',
      '/src/.trivyignore',
      '--skip-dirs',
      '/src/node_modules,/src/legacy,/src/coverage,/src/dist',
      '--exit-code',
      '1',
      '/src',
    ]),
  image: (tag) => {
    if (!tag) {
      throw new Error('usage: scan.mjs image <tag>');
    }
    const dir = mkdtempSync(join(tmpdir(), 'brt-image-'));
    try {
      const saved = run('docker', ['save', tag, '-o', join(dir, 'image.tar')]);
      if (saved !== 0) {
        return saved;
      }
      return docker([
        ...trivyCache,
        '-v',
        `${dir}:/image:ro`,
        '-v',
        `${repo}/.trivyignore:/.trivyignore:ro`,
        TOOLS.trivy,
        'image',
        '--input',
        '/image/image.tar',
        '--ignore-unfixed',
        '--severity',
        'HIGH,CRITICAL',
        '--ignorefile',
        '/.trivyignore',
        '--exit-code',
        '1',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  workflows: () => docker(['-v', `${repo}:/repo:ro`, '-w', '/repo', TOOLS.actionlint, '-color']),
};

const [name, ...rest] = process.argv.slice(2);
const scan = scans[name];
if (!scan) {
  console.error(`usage: scan.mjs <${Object.keys(scans).join('|')}> [args]`);
  process.exit(2);
}
process.exit(scan(...rest));
