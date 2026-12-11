#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const input = await new Promise((resolve) => {
  let data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (data += chunk));
  process.stdin.on('end', () => resolve(data));
});

let filePath;
try {
  filePath = JSON.parse(input)?.tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!filePath) {
  process.exit(0);
}

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const rel = path.relative(projectDir, path.resolve(projectDir, filePath)).split(path.sep).join('/');
if (rel.startsWith('..')) {
  process.exit(0);
}

const block = (reason) => {
  process.stderr.write(`Blocked by .claude/hooks/guard-files.mjs: ${reason}\n`);
  process.exit(2);
};

const relLower = rel.toLowerCase();
const base = path.posix.basename(relLower);
if ((base === '.env' || base.startsWith('.env.')) && base !== '.env.example') {
  block(`"${rel}" may contain secrets. Edit env/.env.example instead and let humans manage real .env files.`);
}

if (relLower === 'legacy' || relLower.startsWith('legacy/')) {
  block(
    `"${rel}" is the original prototype kept as a review baseline. Do not modify it; change the new code instead.`,
  );
}

if (/^migrations\/(postgres|mysql)\/.+\.sql$/.test(relLower)) {
  let committedPaths = [];
  try {
    committedPaths = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', '--', 'migrations'], {
      cwd: projectDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .map((line) => line.toLowerCase());
  } catch {
    committedPaths = [];
  }
  if (committedPaths.includes(relLower)) {
    block(
      `"${rel}" is already committed, and applied migrations are immutable. Create a new paired migration with /add-migration.`,
    );
  }
}

process.exit(0);
