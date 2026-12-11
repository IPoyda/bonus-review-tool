#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const port = process.env.APP_PORT ?? '3000';
const baseUrl = `http://127.0.0.1:${port}`;

const sh =
  (command, args, env = {}) =>
  () =>
    spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

function composeSmoke() {
  const env = { E2E_DIALECT: 'mysql', E2E_BASE_URL: baseUrl };
  sh('docker', ['compose', 'down', '--volumes'], env)();
  try {
    return (
      sh('docker', ['compose', 'up', '--detach', '--wait', '--build'], env)() &&
      sh('npm', ['run', 'test:e2e'], env)()
    );
  } finally {
    sh('docker', ['compose', 'down', '--volumes'], env)();
  }
}

const steps = [
  ['check: typecheck, lint, format, unit + coverage', sh('npm', ['run', 'check'])],
  ['integration: MySQL + PostgreSQL', sh('npm', ['run', 'test:integration'])],
  ['e2e-compose: mysql', composeSmoke],
  ['security: npm audit (runtime deps, high+)', sh('npm', ['audit', '--omit=dev', '--audit-level=high'])],
  ['security: gitleaks (full history)', sh('node', ['scripts/ci/scan.mjs', 'secrets'])],
  ['security: Trivy filesystem', sh('node', ['scripts/ci/scan.mjs', 'fs'])],
  ['security: actionlint', sh('node', ['scripts/ci/scan.mjs', 'workflows'])],
  [
    'image: build + Trivy',
    () =>
      sh('docker', ['build', '--tag', 'bonus-review-tool:ci', '.'])() &&
      sh('node', ['scripts/ci/scan.mjs', 'image', 'bonus-review-tool:ci'])(),
  ],
];

const results = [];
for (const [name, run] of steps) {
  console.log(`\n━━ ${name}`);
  const started = Date.now();
  const ok = run();
  results.push({ name, ok, seconds: Math.round((Date.now() - started) / 1000) });
}

console.log('\n━━ ci:local summary');
for (const { name, ok, seconds } of results) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${seconds}s)`);
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
