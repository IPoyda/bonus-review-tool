import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const workflows = readdirSync('.github/workflows')
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => ({ file: f, text: readFileSync(`.github/workflows/${f}`, 'utf8') }));

const DIGEST = /@sha256:[0-9a-f]{64}$/;

describe('AC-017.4: CI is pinned and least-privilege', () => {
  it('has a workflow', () => {
    expect(workflows.map((w) => w.file)).toContain('ci.yml');
  });

  it('references every action by a full commit SHA', () => {
    for (const { file, text } of workflows) {
      const uses = [...text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1] ?? '');
      expect(uses.length, file).toBeGreaterThan(0);
      for (const ref of uses) {
        expect(ref, `${file}: ${ref}`).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/);
      }
    }
  });

  it('grants read-only contents at the top, and nothing more anywhere', () => {
    for (const { file, text } of workflows) {
      expect(text, file).toMatch(/^permissions:\n {2}contents: read\n/m);
      expect(text, file).not.toMatch(/:\s*write\b/);
      expect(text, file).not.toMatch(/write-all/);
    }
  });

  it('does not keep the checkout token in the workspace', () => {
    for (const { file, text } of workflows) {
      const checkouts = text.match(/uses: actions\/checkout@/g) ?? [];
      const disabled = text.match(/persist-credentials: false/g) ?? [];
      expect(disabled.length, file).toBe(checkouts.length);
    }
  });

  it('defines every job of SPEC-017', () => {
    const ci = workflows.find((w) => w.file === 'ci.yml')?.text ?? '';
    for (const job of ['check', 'integration', 'e2e-compose', 'security', 'image']) {
      expect(ci).toMatch(new RegExp(`^ {2}${job}:$`, 'm'));
    }
  });
});

describe('AC-017.4: every container image is pinned by digest', () => {
  const refs = (file: string, pattern: RegExp) =>
    [...readFileSync(file, 'utf8').matchAll(pattern)].map((m) => m[1] ?? '');

  it('scanner images (scripts/ci/tools.mjs)', () => {
    const images = refs('scripts/ci/tools.mjs', /'([^']+)'/g);
    expect(images).toHaveLength(3);
    for (const ref of images) {
      expect(ref, ref).toMatch(DIGEST);
    }
  });

  it('Dockerfile base images (stage names excluded)', () => {
    const stages = new Set(refs('Dockerfile', /^FROM\s+\S+\s+AS\s+(\S+)/gm));
    const bases = refs('Dockerfile', /^FROM\s+(\S+)/gm).filter((ref) => !stages.has(ref));
    expect(bases.length).toBeGreaterThan(0);
    for (const ref of bases) {
      expect(ref, ref).toMatch(DIGEST);
    }
  });

  it('Compose images (the app image built locally excluded)', () => {
    const images = refs('docker-compose.yml', /^\s*image:\s*(\S+)/gm).filter(
      (ref) => !ref.startsWith('bonus-review-tool:'),
    );
    expect(images.length).toBeGreaterThan(0);
    for (const ref of images) {
      expect(ref, ref).toMatch(DIGEST);
    }
  });
});
