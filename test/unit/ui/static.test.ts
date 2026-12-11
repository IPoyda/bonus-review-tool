import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const PUBLIC = 'public';
const files = readdirSync(PUBLIC).map((name) => ({
  name,
  text: readFileSync(path.join(PUBLIC, name), 'utf8'),
}));

describe('public/ is CSP-safe (AC-015.2, S4)', () => {
  it('HTML has no inline scripts, event handler attributes or style attributes', () => {
    for (const { name, text } of files.filter((f) => f.name.endsWith('.html'))) {
      expect(text, name).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
      expect(text, name).not.toMatch(/\son[a-z]+\s*=/i);
      expect(text, name).not.toMatch(/\sstyle\s*=/i);
      expect(text, name).not.toMatch(/<style/i);
    }
  });

  it('JavaScript uses no HTML-parsing sinks', () => {
    for (const { name, text } of files.filter((f) => f.name.endsWith('.js'))) {
      expect(text, name).not.toMatch(
        /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write|\beval\(|new Function\(/,
      );
    }
  });
});
