#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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
const prettier = path.join(projectDir, 'node_modules', '.bin', 'prettier');
const formattable = /\.(ts|mts|js|mjs|json|md|ya?ml|css|html)$/.test(filePath);
if (!formattable || !existsSync(prettier)) {
  process.exit(0);
}

try {
  execFileSync(prettier, ['--write', '--log-level', 'warn', filePath], { cwd: projectDir, stdio: 'ignore' });
} catch {}
process.exit(0);
